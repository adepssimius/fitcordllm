import type { BriefThreads } from "discordllm";
import type { WorkspaceRef, Workspaces } from "./git/workspaces.js";

/**
 * What a brief's thread says about its work: `2026-12-15 morning-brief [pending]`.
 *
 * A brief writes files — the day's log entry — that exist only in its own
 * clone until someone ships them. The title is how an unsaved day is seen
 * without opening anything.
 */

/** Holds work that is not on the base branch, or has not finished its first run. */
export const PENDING = "pending";
/** Its work reached the base branch. Set only by a ship that returned a commit. */
export const SHIPPED = "shipped";
/** Holds nothing to ship. */
export const NO_CHANGES = "no changes";

/**
 * The status after a turn. It can fall back to pending, when a later answer
 * edits a file again, but never rises to shipped: an empty clone is not proof
 * that anything was published.
 */
export function statusAfterTurn(current: string, unshipped: number): string {
  if (unshipped > 0) return PENDING;
  return current === SHIPPED ? SHIPPED : NO_CHANGES;
}

export function briefThreads(workspaces: Pick<Workspaces, "status">): BriefThreads {
  return {
    opening: PENDING,
    async settle(session: WorkspaceRef, current: string) {
      return statusAfterTurn(current, (await workspaces.status(session)).unshipped.length);
    },
  };
}
