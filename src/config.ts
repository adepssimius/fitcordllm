import { join } from "node:path";
import { optionalString, z, type Config as LibConfig } from "discordllm";

/**
 * fitcordllm's own settings. The library reads everything that is the same
 * for any bot (credentials, quota, Discord, schedules, profiles); these are
 * the repository, the git identity, and the Suunto and Liftosaur accounts.
 *
 * Every one can be set plainly — the default for every profile — or as
 * `PROFILE_<NAME>_<VARIABLE>` for one profile. Mind that with secrets: a plain
 * `GITHUB_TOKEN` would be every profile's token.
 */
export const env = {
  /**
   * The repository each thread works in, as `owner/name` on GitHub.
   * GIT_REMOTE_URL overrides the derived URL — tests and local development
   * point it at a bare repository on disk.
   */
  GIT_REPO: optionalString,
  GIT_REMOTE_URL: optionalString,
  /** Unset means whatever the remote's HEAD points at. */
  GIT_BASE_BRANCH: optionalString,
  GIT_BRANCH_PREFIX: z.string().default("fitcord"),
  /** Held by the bot process only. No agent tool or subprocess receives it. */
  GITHUB_TOKEN: optionalString,
  GIT_AUTHOR_NAME: z.string().default("fitcordllm"),
  GIT_AUTHOR_EMAIL: z.string().default("fitcordllm@users.noreply.github.com"),
  GIT_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  /** Where the clones live. Shared by every profile; each clone is named by its session. */
  WORKSPACES_DIR: optionalString,
  /**
   * A workspace with nothing unshipped is deleted after this long without a
   * turn. The thread itself stays resumable: the clone is recreated at the
   * same path the next time someone writes in it.
   */
  WORKSPACE_IDLE_DAYS: z.coerce.number().int().positive().default(14),
  /**
   * Repository instructions appended to the system prompt, relative to the
   * workspace root. Skipped when the file is missing or a CLAUDE.md exists
   * (Claude Code loads that one by itself).
   */
  REPO_INSTRUCTIONS_FILE: z.string().default("AGENTS.md"),

  /**
   * Where the Suunto CLI comes from. The default is upstream; point
   * SUUNTOOL_REPO at a fork to run a build with a feature upstream lacks. The
   * release for SUUNTOOL_VERSION is downloaded once and cached under DATA_DIR.
   * One binary serves every profile, so these four are read plainly only.
   */
  SUUNTOOL_REPO: z.string().default("tajchert/suuntool"),
  /** A release tag, or `latest`. */
  SUUNTOOL_VERSION: z.string().default("latest"),
  /** Use this binary and skip the download entirely. */
  SUUNTOOL_BIN: optionalString,
  /** Sent when resolving releases — only needed for a private fork. */
  SUUNTOOL_GITHUB_TOKEN: optionalString,
  SUUNTOOL_MCP_ARGS: z.string().default("mcp --allow-write --allow-destructive"),

  /** The session key is the secret; the rest are cosmetic or TOTP inputs. */
  SUUNTOOL_SESSION_KEY: optionalString,
  SUUNTOOL_EMAIL: optionalString,
  SUUNTOOL_USERNAME: optionalString,
  SUUNTOOL_USER_KEY: optionalString,
  SUUNTOOL_COUNTRY: optionalString,
  SUUNTOOL_OFFSET_MS: z.coerce.number().int().default(0),

  LIFTOSAUR_API_KEY: optionalString,
  LIFTOSAUR_MCP_URL: z.string().default("https://www.liftosaur.com/mcp"),
};

export const EnvSchema = z.object(env);
export type FitEnv = z.infer<typeof EnvSchema>;

/** Variables whose values must never reach a log line. */
export const SECRETS = ["GITHUB_TOKEN", "SUUNTOOL_GITHUB_TOKEN", "SUUNTOOL_SESSION_KEY", "SUUNTOOL_USER_KEY", "LIFTOSAUR_API_KEY"];

/** What this bot's own modules take: its variables, plus the few of the library's they read. */
export interface Config extends FitEnv {
  /** The profile's name. */
  readonly name: string;
  readonly DATA_DIR: string;
  readonly BOT_TIMEZONE: string;
  /** Where the bot's own git calls fetch from and push to. */
  readonly remoteUrl: string | undefined;
  readonly workspacesDir: string;
}

/** The part read before any profile exists: where the shared Suunto binary comes from. */
export type CoreConfig = Pick<Config, "DATA_DIR" | "SUUNTOOL_REPO" | "SUUNTOOL_VERSION" | "SUUNTOOL_BIN" | "SUUNTOOL_GITHUB_TOKEN">;

export function fitConfig(lib: Pick<LibConfig, "name" | "DATA_DIR" | "BOT_TIMEZONE">, own: FitEnv): Config {
  return {
    ...own,
    name: lib.name,
    DATA_DIR: lib.DATA_DIR,
    BOT_TIMEZONE: lib.BOT_TIMEZONE,
    remoteUrl: own.GIT_REMOTE_URL ?? (own.GIT_REPO ? `https://github.com/${own.GIT_REPO}.git` : undefined),
    workspacesDir: own.WORKSPACES_DIR ?? join(lib.DATA_DIR, "threads"),
  };
}

/** A config straight from an environment, for the one profile called `default`. For tests and `prepare`. */
export function loadConfig(from: NodeJS.ProcessEnv = process.env): Config {
  return fitConfig(
    { name: "default", DATA_DIR: from.DATA_DIR ?? "/data", BOT_TIMEZONE: from.BOT_TIMEZONE ?? "UTC" },
    EnvSchema.parse(from),
  );
}
