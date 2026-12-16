import { describe, expect, it } from "vitest";
import type { WorkspaceStatus } from "./git/workspaces.js";
import { BRIEF_NOTE, FITCORD_SERVER, systemAppend, workspaceLines } from "./prompts.js";

const sys = (over: Partial<Parameters<typeof systemAppend>[0]> = {}) =>
  systemAppend({
    repo: "someone/training",
    base: "master",
    timeZone: "America/New_York",
    hasSuunto: true,
    hasLiftosaur: true,
    botTool: (n) => `mcp__${FITCORD_SERVER}__${n}`,
    ...over,
  });

const status = (over: Partial<WorkspaceStatus> = {}): WorkspaceStatus => ({
  dir: "/data/threads/abc",
  branch: "fitcord/2026-10-02-long-run-abc123",
  base: "master",
  unshipped: [],
  behind: 0,
  merging: false,
  conflicts: [],
  ...over,
});

describe("system prompt", () => {
  it("names the real base branch, so 'main' is never guessed", () => {
    expect(sys()).toContain("lands on `master`");
    expect(sys({ base: "main" })).toContain("lands on `main`");
  });

  it("separates editing from publishing", () => {
    const p = sys();
    expect(p).toContain("A request to change\n  something is not a request to ship it");
    expect(p).toContain("offer to ship; then\n  wait");
  });

  it("forbids claiming a push that did not happen", () => {
    expect(sys()).toContain("unless `ship` returned\na commit id");
  });

  it("says account writes are not held back by ship", () => {
    expect(sys()).toContain("is not held back by `ship`");
  });

  it("admits it when the account tools are missing instead of implying them", () => {
    const p = sys({ hasSuunto: false, hasLiftosaur: false });
    expect(p).toContain("No Suunto or Liftosaur tools are connected");
    expect(p).not.toContain("mcp__suuntool__");
  });

  it("carries the repository's instructions when given them", () => {
    const p = sys({ instructions: "Make the edit and stop.", instructionsFile: "AGENTS.md" });
    expect(p).toContain("## Repository instructions (AGENTS.md)");
    expect(p).toContain("Make the edit and stop.");
  });

  it("asks for real markdown tables, which the bot redraws, not hand-aligned code blocks", () => {
    const p = sys();
    expect(p).toContain("write an ordinary markdown table");
    expect(p).toContain("GREEN, AMBER or RED");
    expect(p).not.toContain("Never use markdown tables");
  });

  it("says how the roster works, and that it restricts nothing", () => {
    expect(sys()).toContain("mcp__fitcord__people_set");
    expect(sys()).toContain("grants and restricts nothing");
  });

  it("adds no empty instructions section", () => {
    expect(sys({ instructions: "   " })).not.toContain("Repository instructions");
  });
});

describe("the turn header's lines about this thread", () => {
  const header = (over: Partial<WorkspaceStatus> = {}): string => workspaceLines(status(over)).join("\n");

  it("names the branch and its base", () => {
    expect(header()).toContain("- Branch: fitcord/2026-10-02-long-run-abc123 (base: master)");
  });

  it("reports a clean thread plainly", () => {
    expect(header()).toContain("Unshipped changes in this thread: none");
    expect(header()).not.toContain("has not picked up");
  });

  it("lists what is unshipped and how far behind the thread is", () => {
    const h = header({ unshipped: ["log/2026-10-02.md", "plan.md"], behind: 3 });
    expect(h).toContain("2 file(s) — log/2026-10-02.md, plan.md");
    expect(h).toContain("master has 3 commit(s) this thread has not picked up");
  });

  it("caps a long file list", () => {
    const many = Array.from({ length: 20 }, (_, i) => `endurance/${i}.md`);
    expect(header({ unshipped: many })).toContain("and 8 more");
  });

  it("says where an unfinished merge stands", () => {
    expect(header({ merging: true, conflicts: ["plan.md"] })).toContain("Conflicts remain in: plan.md");
    expect(header({ merging: true })).toContain("`sync` will conclude it");
  });

  it("is plain lines, so a prompt never opens with a tag and stays resumable", () => {
    for (const l of workspaceLines(status({ unshipped: ["a"], behind: 1, merging: true }))) expect(l.startsWith("- ")).toBe(true);
  });
});

describe("a scheduled run", () => {
  it("is told not to ship, and to ask with a poll rather than in prose", () => {
    expect(BRIEF_NOTE).toContain("Do not ship anything during a scheduled run");
    expect(BRIEF_NOTE).toContain("ask with the poll tool");
  });
});

describe("polls", () => {
  it("tells the agent an unanswered poll is not an answer", () => {
    expect(sys()).toContain("A poll that is never answered means you do not have the answer");
  });

  it("treats a yes on a ship poll as the request to ship", () => {
    expect(sys()).toContain('"Ship this to master?"');
  });
});
