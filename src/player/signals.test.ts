import { describe, expect, test } from "vitest";
import { scenarios } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";
import { defaults, everySession, loadSession } from "./session";
import { signals, stateOf } from "./signals";

const of = (id: keyof typeof scenarios, params = {}, run?: string) => {
  const s: Scenario = scenarios[id];
  return signals(loadSession(s, { ...defaults(s), ...params }, run));
};
const told = (id: keyof typeof scenarios, name: string, params = {}, run?: string) => of(id, params, run).find((s) => s.name === name)!.spans.map((x) => x.now);

describe("the timeline records what goroutines share", () => {
  test("a buffer fills up and never holds more than it can", () => {
    const [ch] = of("buffer");
    expect(ch.kind).toBe("chan");
    expect(Math.max(...ch.spans.map((s) => s.level!))).toBe(1);
    expect(ch.spans[0]).toMatchObject({ rest: true, level: 0 });
  });
  test("a WaitGroup ends at zero", () => { expect(told("counter", "wg").at(-1)).toBe("0 left"); });
  test("a lock is never passed on without being free in between", () => {
    const held = told("locked", "mu");
    expect(held.filter((x) => x !== "free").length).toBeGreaterThan(1);
    held.forEach((x, i) => { if (x !== "free") expect(held[i + 1] ?? "free").toBe("free"); });
  });
  test("a lost update shows as a second write of the same value", () => {
    const { spans } = of("lost", {}, "lost").find((s) => s.kind === "mem")!;
    expect(spans.map((s) => s.text)).toEqual(["0", "1", "1"]);
    expect(spans.map((s) => !!s.lost)).toEqual([false, false, true]);
  });
  test("a handoff without a buffer leaves nothing to record", () => { expect(of("handoff", { buffer: "0" })).toEqual([]); });
  test("closing shows, even on a channel that stores nothing", () => { expect(of("closing").some((s) => s.spans.some((x) => x.closed))).toBe(true); });
});

test("in every run, stretches follow each other without gaps, and every goroutine has a state", () => {
  for (const s of Object.values(scenarios) as Scenario[]) for (const session of everySession(s)) {
    for (const { spans } of signals(session)) {
      spans.forEach((x, i) => { expect(x.to).toBeGreaterThanOrEqual(x.from); if (i) expect(x.from).toBe(spans[i - 1].to + 1); });
      expect(spans.at(-1)!.to).toBe(session.run.snapshots.length - 1);
    }
    for (const snap of session.run.snapshots) for (const g of snap.goroutines) expect(stateOf(g, snap)).toMatch(/^[a-z ]+$/);
  }
});
