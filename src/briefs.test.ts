import { describe, expect, it, vi } from "vitest";
import { briefThreads, NO_CHANGES, PENDING, SHIPPED, statusAfterTurn } from "./briefs.js";
import type { Workspaces } from "./git/workspaces.js";
import { fitTools } from "./tools.js";

describe("a brief's status after a turn", () => {
  it("is pending whenever something is unshipped, even after an earlier ship", () => {
    for (const s of [PENDING, NO_CHANGES, SHIPPED]) expect(statusAfterTurn(s, 1)).toBe(PENDING);
  });

  it("never becomes shipped just because nothing is left", () => {
    expect(statusAfterTurn(PENDING, 0)).toBe(NO_CHANGES);
    expect(statusAfterTurn(NO_CHANGES, 0)).toBe(NO_CHANGES);
    expect(statusAfterTurn(SHIPPED, 0)).toBe(SHIPPED);
  });

  it("is read from the brief's own clone", async () => {
    const status = vi.fn(async () => ({ unshipped: ["log/2026-12-15.md"] }));
    const t = briefThreads({ status } as unknown as Workspaces);
    expect(await t.settle({ id: "s1", branch: "b" } as never, NO_CHANGES)).toBe(PENDING);
    expect(status).toHaveBeenCalledWith(expect.objectContaining({ id: "s1" }));
  });
});

describe("ship reports a commit", () => {
  const run = async (ship: () => Promise<unknown>): Promise<number> => {
    const onShipped = vi.fn();
    const tools = fitTools({
      workspaces: { ship } as unknown as Workspaces,
      session: { id: "s1", branch: "b" },
      interactive: true,
      onShipped,
    });
    await tools.find((t) => t.name === "ship")!.handler({ message: "Log the day" } as never);
    return onShipped.mock.calls.length;
  };

  it("only when one landed", async () => {
    expect(await run(async () => ({ state: "shipped", base: "master", sha: "0123456789ab", files: [] }))).toBe(1);
    expect(await run(async () => ({ state: "nothing", base: "master" }))).toBe(0);
    expect(await run(async () => ({ state: "conflicts", base: "master", conflicts: ["a"] }))).toBe(0);
    expect(await run(async () => Promise.reject(new Error("push refused")))).toBe(0);
  });
});
