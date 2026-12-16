import { describe, expect, it, vi } from "vitest";
import type { Workspaces } from "./git/workspaces.js";
import { describeShip, describeSync, fitTools } from "./tools.js";

const workspaces = { status: vi.fn(), ship: vi.fn(), sync: vi.fn(), reset: vi.fn() } as unknown as Workspaces;
const names = (interactive: boolean): string[] =>
  fitTools({ workspaces, session: { id: "s1", branch: "fitcord/x" }, interactive }).map((t) => t.name);

describe("tool surface", () => {
  it("gives a scheduled run no way to publish", () => {
    expect(names(false)).toEqual(["workspace_status"]);
  });

  it("gives a conversation ship, sync and reset", () => {
    expect(names(true)).toEqual(["workspace_status", "ship", "sync", "workspace_reset"]);
  });
});

describe("tool results", () => {
  it("reports a ship with the commit and the files", () => {
    const out = describeShip({
      state: "shipped",
      base: "master",
      sha: "0123456789abcdef0123",
      files: ["A\tlog/2026-10-02.md", "M\tplan.md"],
    });
    expect(out).toContain("Shipped to master as commit 0123456789");
    expect(out).toContain("- A log/2026-10-02.md");
  });

  it("tells the agent how to get out of a conflict without git", () => {
    const out = describeSync({ state: "conflicts", base: "master", conflicts: ["plan.md"] });
    expect(out).toContain("- plan.md");
    expect(out).toContain("call `sync` again");
    expect(out).toContain("Do not stage or commit");
  });

  it("names the right tool to call again after a ship conflict", () => {
    expect(describeShip({ state: "conflicts", base: "master", conflicts: ["plan.md"] })).toContain("call `ship` again");
  });

  it("does not call an empty ship a success", () => {
    expect(describeShip({ state: "nothing", base: "master" })).toContain("Nothing to ship");
  });
});
