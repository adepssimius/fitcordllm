import { tool, z, type SdkMcpToolDefinition } from "discordllm";
import type { ShipResult, SyncResult, WorkspaceRef, Workspaces } from "./git/workspaces.js";

/**
 * This bot's own tools, served in-process alongside the library's polls and
 * schedules.
 *
 * They exist because publishing needs something the agent must not hold: the
 * GitHub token. So the bot does the work and the model supplies only the
 * intent — a commit message.
 *
 * They are built per turn and close over that turn's session, so there is no
 * session argument for the model to get wrong — `ship` can only ever ship the
 * thread it was called from.
 */

export interface FitToolDeps {
  readonly workspaces: Workspaces;
  readonly session: WorkspaceRef;
  /**
   * False for a scheduled run. A brief nobody is watching gets the read-only
   * tool and nothing else: the publishing tools are not registered at all,
   * rather than registered and trusted not to be called.
   */
  readonly interactive: boolean;
  /** Called once a ship has landed a commit on the base branch, and for no other outcome. */
  readonly onShipped?: () => void;
}

const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });
const failure = (s: string) => ({ content: [{ type: "text" as const, text: s }], isError: true });
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function conflictText(base: string, conflicts: readonly string[], tool: string): string {
  return [
    `Merging ${base} left conflicts in ${conflicts.length} file(s):`,
    ...conflicts.map((c) => `- ${c}`),
    "",
    "Open each file, resolve the conflict markers by editing it so it reads the way it should,",
    `then call \`${tool}\` again. Do not stage or commit anything yourself.`,
  ].join("\n");
}

export function describeSync(r: SyncResult): string {
  if (r.state === "up-to-date") return `This thread already has everything on ${r.base}.`;
  if (r.state === "conflicts") return conflictText(r.base, r.conflicts, "sync");
  if (r.commits.length === 0) return `Merge of ${r.base} concluded. This thread is up to date.`;
  return [
    `Merged ${r.commits.length} commit(s) from ${r.base} into this thread:`,
    ...r.commits.map((c) => `- ${c}`),
  ].join("\n");
}

export function describeShip(r: ShipResult): string {
  if (r.state === "nothing") return `Nothing to ship: this thread has no changes that are not already on ${r.base}.`;
  if (r.state === "conflicts") return conflictText(r.base, r.conflicts, "ship");
  return [
    `Shipped to ${r.base} as commit ${r.sha.slice(0, 10)}. ${r.files.length} file(s):`,
    ...r.files.slice(0, 60).map((f) => `- ${f.replace("\t", " ")}`),
    ...(r.files.length > 60 ? [`- …and ${r.files.length - 60} more`] : []),
  ].join("\n");
}

/** Available in every run, scheduled or not: it cannot publish anything. */
export const READ_TOOL_NAMES = ["workspace_status"] as const;
export const INTERACTIVE_TOOL_NAMES = ["ship", "sync", "workspace_reset"] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fitTools(deps: FitToolDeps): SdkMcpToolDefinition<any>[] {
  const { workspaces, session } = deps;

  const workspaceStatus = tool(
    "workspace_status",
    "Show how this thread's clone stands against the base branch: which files it has changed and " +
      "not shipped, and how many base-branch commits it has not picked up.",
    {},
    async () => {
      try {
        const s = await workspaces.status(session, { fetch: true });
        const lines = [`Branch \`${s.branch}\`, base \`${s.base}\`.`];
        lines.push(
          s.unshipped.length === 0
            ? "Nothing unshipped."
            : `Unshipped (${s.unshipped.length}):\n${s.unshipped.map((p) => `- ${p}`).join("\n")}`,
        );
        lines.push(
          s.behind === 0
            ? `Up to date with ${s.base}.`
            : `${s.base} has ${s.behind} commit(s) this thread has not picked up.`,
        );
        if (s.merging) {
          lines.push(
            s.conflicts.length > 0
              ? `A merge is unfinished; conflicts remain in: ${s.conflicts.join(", ")}`
              : "A merge is unfinished but fully resolved; `sync` will conclude it.",
          );
        }
        return text(lines.join("\n"));
      } catch (e) {
        return failure(`Could not read the workspace: ${message(e)}`);
      }
    },
    { annotations: { readOnlyHint: true } },
  );

  if (!deps.interactive) return [workspaceStatus];

  const ship = tool(
    "ship",
    "Publish this thread's work: commit everything it changed and land it on the base branch as a " +
      "single commit. Call this ONLY when the person's current message asks to push, ship or commit. " +
      "Merges the base branch first if it has moved; reports conflicts for you to resolve.",
    {
      message: z
        .string()
        .min(5)
        .max(5000)
        .describe(
          "The commit message, in the style of the repository's existing history (check `git log`). " +
            "A short subject line; add a body after a blank line only if the change needs explaining.",
        ),
    },
    async (a) => {
      try {
        const result = await workspaces.ship(session, a.message);
        if (result.state === "shipped") deps.onShipped?.();
        return text(describeShip(result));
      } catch (e) {
        return failure(`Ship failed, and nothing was published: ${message(e)}`);
      }
    },
  );

  const sync = tool(
    "sync",
    "Merge the base branch's latest commits into this thread's branch. Call when the person asks to " +
      "update the thread, or again after resolving the conflicts a previous call reported.",
    {},
    async () => {
      try {
        return text(describeSync(await workspaces.sync(session)));
      } catch (e) {
        return failure(`Sync failed: ${message(e)}`);
      }
    },
  );

  const workspaceReset = tool(
    "workspace_reset",
    "Throw away EVERYTHING this thread has changed and not shipped, and put it back on the base " +
      "branch's current state. Irreversible. Only when the person explicitly asks to discard the work.",
    {
      confirm: z.literal("discard unshipped work").describe("Must be exactly this phrase."),
    },
    async () => {
      try {
        await workspaces.reset(session);
        return text("This thread's unshipped changes are gone; it now matches the base branch.");
      } catch (e) {
        return failure(`Reset failed: ${message(e)}`);
      }
    },
    { annotations: { destructiveHint: true } },
  );

  return [workspaceStatus, ship, sync, workspaceReset];
}
