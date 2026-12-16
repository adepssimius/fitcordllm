import { access, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { defineBot, type Session, type WorkspaceProvider } from "discordllm";
import { briefThreads, SHIPPED } from "./briefs.js";
import { env, fitConfig, loadConfig, SECRETS } from "./config.js";
import { branchName } from "./git/slug.js";
import { Workspaces, type WorkspaceStatus } from "./git/workspaces.js";
import { phrasebook } from "./phrases.js";
import { gitPolicy } from "./policy.js";
import { BRIEF_NOTE, FITCORD_SERVER, systemAppend, workspaceLines } from "./prompts.js";
import { ensureSuuntool, type SuuntoolInstall } from "./suunto/install.js";
import { prepareExternalTools } from "./suunto/mcp.js";
import { fitTools } from "./tools.js";

/**
 * fitcordllm: Claude, in Discord, working in a training repository.
 *
 * Everything that is the same for any bot of this shape — threads, the ledger,
 * schedules, polls, profiles, the options that keep the agent contained — is
 * discordllm's. What is here is what is this bot's: every thread gets its own
 * clone of the repository on its own branch, the agent has a shell to run the
 * repository's scripts with, and nothing reaches the base branch until the
 * person says "push it" and the `ship` tool does it with a token the agent
 * never holds.
 *
 * There is no approval ladder here. What stands in for it is that publishing
 * is one tool, registered only when a person is in the thread.
 */

/**
 * The repository's own instructions, for the system prompt.
 *
 * Claude Code loads a CLAUDE.md by itself. A repository that keeps its
 * instructions in AGENTS.md only gets them if someone hands them over, so the
 * bot does — and stays out of the way when a CLAUDE.md is present, which would
 * otherwise put the same text in the prompt twice.
 */
export async function repoInstructions(dir: string, file: string): Promise<string | undefined> {
  if (file.length === 0) return undefined;
  for (const own of ["CLAUDE.md", join(".claude", "CLAUDE.md")]) {
    try {
      await access(join(dir, own));
      return undefined;
    } catch {
      /* not there — keep looking */
    }
  }
  try {
    return await readFile(join(dir, file), "utf8");
  } catch {
    return undefined;
  }
}

export default defineBot({
  name: "fitcordllm",
  // The job is editing a repository and running its scripts. Safe here because
  // no token the agent could find is on its side of the fence: the GitHub token
  // stays in this process, and the Suunto session is the person's own.
  shell: true,
  // The repository's own skills are part of what the agent is here to work with.
  skills: true,
  // The athlete, a coach and whoever maintains the bot share its threads.
  people: true,
  botServer: FITCORD_SERVER,
  secrets: SECRETS,
  env,
  envAliases: { FITCORD_PROFILES: "BOT_PROFILES" },
  defaults: {
    // Authoring a training week is a few dozen file writes.
    AGENT_MAX_TURNS: "80",
    AGENT_BUILTIN_TOOLS: "Read,Write,Edit,Glob,Grep,Bash,WebSearch,Skill,TodoWrite",
  },

  /** One Suunto binary for everyone. A failure disables Suunto tools and is logged, but does not stop the bot. */
  async prepare({ cfg, log }): Promise<SuuntoolInstall | undefined> {
    return ensureSuuntool({ ...loadConfig(process.env), DATA_DIR: cfg.DATA_DIR }, log);
  },

  async setup({ cfg: lib, env: own, log, shared, sessions }) {
    const cfg = fitConfig(lib, own);
    if (!cfg.remoteUrl) throw new Error("no repository — set GIT_REPO (owner/name)");

    await mkdir(cfg.workspacesDir, { recursive: true });
    const workspaces = new Workspaces(cfg, log);

    // Resolve the base branch now, so a wrong repository or a bad token is a
    // startup error in the log rather than the first thing a thread says.
    let base = "unknown";
    try {
      base = await workspaces.baseBranch();
    } catch (e) {
      log.error({ err: e, repo: cfg.GIT_REPO }, "cannot reach the repository — this profile's threads will fail until fixed");
    }

    const external = await prepareExternalTools(cfg, log, shared as SuuntoolInstall | undefined);

    const workspace: WorkspaceProvider = {
      ensure: (session) => workspaces.ensure(session),
      dirFor: (session) => workspaces.dirFor(session.id),
      /** Removes clones that are idle and hold nothing unshipped. Each profile sweeps its own. */
      async maintain() {
        await workspaces.sweep(async (id) => {
          const s = await sessions.byId(id);
          if (!s) return undefined;
          // A running session is never idle, whatever its timestamps say.
          const lastActiveAt = s.status === "running" ? Date.now() : (s.lastTurnAt ?? s.createdAt);
          return { branch: s.branch, lastActiveAt, mine: s.profile === cfg.name };
        });
      },
    };

    return {
      servers: external.servers,
      workspace,
      policy: gitPolicy,
      phrasebook,
      briefNote: BRIEF_NOTE,
      briefThreads: briefThreads(workspaces),
      agentEnv: {
        // Without these git inside the workspace refuses to stash or commit,
        // and prompts on a terminal that does not exist.
        GIT_TERMINAL_PROMPT: "0",
        // The agent runs the repository's Python scripts. Bytecode caches
        // written into the clone would show up as unshipped files, and `ship`
        // would publish them.
        PYTHONDONTWRITEBYTECODE: "1",
        GIT_AUTHOR_NAME: cfg.GIT_AUTHOR_NAME,
        GIT_AUTHOR_EMAIL: cfg.GIT_AUTHOR_EMAIL,
        GIT_COMMITTER_NAME: cfg.GIT_AUTHOR_NAME,
        GIT_COMMITTER_EMAIL: cfg.GIT_AUTHOR_EMAIL,
        // Where the Suunto session file is, so the CLI also works from Bash.
        ...external.env,
      },
      startup: {
        repo: cfg.GIT_REPO ?? cfg.GIT_REMOTE_URL,
        base,
        workspaces: cfg.workspacesDir,
        suuntool: external.suuntoSource ?? "disabled",
        liftosaur: external.hasLiftosaur ? "enabled" : "disabled",
      },

      /** The branch a new thread's clone will be on. Stored with the session. */
      refFor: ({ id, title, kind }) =>
        branchName({
          prefix: cfg.GIT_BRANCH_PREFIX,
          // A brief's title opens with its date; the branch gets the date once.
          title: kind === "brief" ? title.replace(/^\d{4}-\d{2}-\d{2}\s+/, "") : title,
          sessionId: id,
          at: new Date(),
          timeZone: cfg.BOT_TIMEZONE,
        }),

      /** What a thread is holding, for the `threads` report — at no model cost. */
      async threadLine(session: Session) {
        if (!(await workspaces.exists(session.id))) {
          return `\`${session.branch}\` · clone removed (idle, nothing unshipped) — it comes back when you write in the thread`;
        }
        try {
          const st = await workspaces.status(session);
          const parts = [st.unshipped.length === 0 ? "nothing unshipped" : `**${st.unshipped.length} unshipped file(s)**`];
          if (st.behind > 0) parts.push(`${st.behind} behind ${st.base}`);
          if (st.merging) parts.push("merge unfinished");
          return `\`${session.branch}\` · ${parts.join(" · ")}`;
        } catch {
          return `\`${session.branch}\` · clone unreadable`;
        }
      },

      async turn(info) {
        // Read once and used three times: the header, the prompt, the tools.
        let status: WorkspaceStatus | undefined;
        try {
          status = await workspaces.status(info.session, { fetch: true });
        } catch (e) {
          log.warn({ err: e, sessionId: info.session.id }, "could not read workspace status for the turn header");
        }

        return {
          systemPrompt: systemAppend({
            repo: cfg.GIT_REPO ?? cfg.GIT_REMOTE_URL ?? "the repository",
            base: status?.base ?? (await workspaces.baseBranch().catch(() => "the base branch")),
            timeZone: info.timeZone,
            hasSuunto: external.hasSuunto,
            hasLiftosaur: external.hasLiftosaur,
            instructions: await repoInstructions(info.dir, cfg.REPO_INSTRUCTIONS_FILE),
            instructionsFile: cfg.REPO_INSTRUCTIONS_FILE,
            botTool: info.botTool,
          }),
          headerLines: status ? workspaceLines(status) : [],
          tools: fitTools({
            workspaces,
            session: info.session,
            interactive: info.interactive,
            onShipped: () => info.setBriefStatus(SHIPPED),
          }),
        };
      },
    };
  },
});
