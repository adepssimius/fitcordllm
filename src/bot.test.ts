import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import bot, { repoInstructions } from "./bot.js";
import { fitConfig, loadConfig, SECRETS } from "./config.js";

describe("the definition", () => {
  it("has a shell and the repository's skills, and no approval ladder", () => {
    expect(bot.shell).toBe(true);
    expect(bot.skills).toBe(true);
    expect(bot.tiers).toBeUndefined();
    expect(bot.defaults?.AGENT_BUILTIN_TOOLS).toContain("Bash");
  });

  it("keeps its in-process server's name and the old name for the profile list", () => {
    expect(bot.botServer).toBe("fitcord");
    expect(bot.envAliases).toMatchObject({ FITCORD_PROFILES: "BOT_PROFILES" });
  });

  it("keeps a roster, since an athlete, a coach and the bot's developer share its threads", () => {
    expect(bot.people).toBe(true);
  });

  it("keeps every token out of the logs", () => {
    expect(bot.secrets).toEqual(SECRETS);
    for (const s of ["GITHUB_TOKEN", "SUUNTOOL_SESSION_KEY", "LIFTOSAUR_API_KEY"]) expect(SECRETS).toContain(s);
  });
});

describe("settings", () => {
  it("derive the remote from owner/name, and let a URL override it", () => {
    expect(loadConfig({ GIT_REPO: "someone/training" }).remoteUrl).toBe("https://github.com/someone/training.git");
    expect(loadConfig({ GIT_REPO: "someone/training", GIT_REMOTE_URL: "/srv/bare.git" }).remoteUrl).toBe("/srv/bare.git");
    expect(loadConfig({}).remoteUrl).toBeUndefined();
  });

  it("keep every profile's clones under one directory on the volume", () => {
    const own = loadConfig({ DATA_DIR: "/data" });
    expect(fitConfig({ name: "amy", DATA_DIR: "/data", BOT_TIMEZONE: "UTC" }, own)).toMatchObject({
      name: "amy",
      workspacesDir: "/data/threads",
    });
  });
});

describe("the repository's instructions", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "fitcord-instr-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("are handed over from AGENTS.md", async () => {
    writeFileSync(join(dir, "AGENTS.md"), "Make the edit and stop.");
    expect(await repoInstructions(dir, "AGENTS.md")).toBe("Make the edit and stop.");
  });

  it("are left to Claude Code when a CLAUDE.md exists, so they are not in the prompt twice", async () => {
    writeFileSync(join(dir, "AGENTS.md"), "x");
    mkdirSync(join(dir, ".claude"));
    writeFileSync(join(dir, ".claude", "CLAUDE.md"), "y");
    expect(await repoInstructions(dir, "AGENTS.md")).toBeUndefined();
  });

  it("are simply absent when the file is, or when it is turned off", async () => {
    expect(await repoInstructions(dir, "AGENTS.md")).toBeUndefined();
    writeFileSync(join(dir, "AGENTS.md"), "x");
    expect(await repoInstructions(dir, "")).toBeUndefined();
  });
});
