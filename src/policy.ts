import { resolve } from "node:path";
import { ALLOW, deny, fieldString, inside, type Decision, type PolicyCall } from "discordllm";

/**
 * This bot's own rules on tool calls, run after the library's. Pure, so every
 * rule is unit tested.
 *
 * What this is and is not. The agent here has Bash and can edit files — that
 * is the job — so this is not the boundary that keeps the base branch safe.
 * That boundary is that the agent holds no git credential: the clone's remote
 * is plain https and the token lives only in the bot process (git/workspaces.ts).
 *
 * The library already keeps file edits inside the thread's own clone, so one
 * thread cannot scribble on another's work or on the bot's database. This adds
 * two narrower things:
 *  - git's own files are not edited by hand;
 *  - the git commands that would fight the ship/sync model become a clear
 *    refusal naming the tool to use instead, rather than a confusing failure
 *    three steps later.
 *
 * A regex over a shell string is not a security control and is not used as one.
 */

const FILE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

/**
 * git subcommands that publish or rewrite branch state. `-C dir`, `-c k=v` and
 * `--no-pager` style options may sit between `git` and the subcommand.
 */
const GIT_WRITE =
  /(?:^|[\s;&|(`])git\b(?:\s+-{1,2}[\w-]+(?:[= ](?!push|pull|commit|merge|rebase|remote)\S+)?)*\s+(push|pull|commit|merge|rebase|remote)\b/;

const GIT_ADVICE: Record<string, string> = {
  push: "publishing goes through the `ship` tool, and only when the person asks for it",
  commit: "do not commit by hand — `ship` commits and publishes when the person asks for it",
  pull: "use the `sync` tool to bring in the base branch",
  merge: "use the `sync` tool to bring in the base branch",
  rebase: "this thread's branch is squashed on `ship`; there is nothing to rebase",
  remote: "the clone's remote is managed by the bot",
};

export function gitPolicy(call: PolicyCall): Decision {
  if (FILE_TOOLS.has(call.toolName)) {
    const raw = fieldString(call.input, "file_path") ?? fieldString(call.input, "notebook_path");
    if (raw && inside(resolve(call.workDir, ".git"), resolve(call.workDir, raw))) {
      return deny(`'${raw}' is inside .git — git's own files are not edited by hand`);
    }
    return ALLOW;
  }

  if (call.toolName === "Bash") {
    const command = fieldString(call.input, "command") ?? "";
    const m = GIT_WRITE.exec(command);
    if (m?.[1]) return deny(`\`git ${m[1]}\` is not run directly here: ${GIT_ADVICE[m[1]] ?? "use the fitcord tools"}`);
  }

  return ALLOW;
}
