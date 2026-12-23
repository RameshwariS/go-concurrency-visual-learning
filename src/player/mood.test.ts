import { describe, expect, test } from "vitest";
import { scenarios } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";
import { moodOf } from "./mood";
import { defaults, loadSession } from "./session";

const moods = (id: keyof typeof scenarios, params = {}, run?: string) => {
  const s: Scenario = scenarios[id];
  const session = loadSession(s, { ...defaults(s), ...params }, run);
  return session.run.snapshots.map((snap) => moodOf(session.run, snap));
};

describe("the gopher reacts to the program", () => {
  test("waits with main, then is glad when the program ends", () => {
    const all = moods("handoff", {}, "main");
    expect(all[0]).toBe("calm");
    expect(all).toContain("waiting");
    expect(all.at(-1)).toBe("happy");
  });
  test("gets dizzy in a deadlock, and only at the end", () => {
    const all = moods("two-locks");
    expect(all.at(-1)).toBe("stuck");
    expect(all.indexOf("stuck")).toBe(all.length - 1);
  });
  test("isn’t glad about an ending with a lost update", () => {
    const all = moods("lost", {}, "lost");
    expect(all.at(-1)).toBe("unsure");
    expect(all).not.toContain("happy");
  });
});
