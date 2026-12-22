import { describe, expect, test } from "vitest";
import { scenarios } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";
import { endingKey, endings } from "@/sim";
import { combinations, loadSession } from "./session";
import { createPlayer, reach } from "./store";
import { rules } from "./rules";

const all = Object.values(scenarios) as Scenario[];
const events = (s: ReturnType<typeof loadSession>) => s.run.snapshots.map((x) => x.event.type);

describe.each(all.map((s) => [s.id, s] as const))("scenario %s", (_, s) => {
  const sessions = combinations(s).flatMap((p) => loadSession(s, p).runs.map((r) => loadSession(s, p, r.key)));

  test("every line a goroutine visits has a place on the stage", () => {
    for (const x of sessions) for (const snap of x.run.snapshots) for (const g of snap.goroutines) {
      const lane = x.scene.lanes.find((l) => l.goroutine === g.name)!;
      expect(lane, g.name).toBeDefined();
      if (g.at) expect(lane.stations.map((k) => k.at)).toContain(g.at);
      for (const c of Object.keys(snap.channels)) expect(x.scene.things.map((k) => k.name)).toContain(c);
    }
  });
  test("each question has exactly one correct answer, and it leaves something to reveal", () => {
    for (const { question: q, gate, run } of sessions) if (q) {
      expect(q.options.filter((o) => o.correct)).toHaveLength(1);
      expect(gate).toBeLessThan(run.snapshots.length - 1);
    }
  });
  test("Go could really run it this way", () => {
    for (const p of combinations(s)) {
      const { program, runs } = loadSession(s, p);
      if (program.steps) continue;
      const { endings: all, complete } = endings(program);
      const shown = runs.map((r) => { const { run } = loadSession(s, p, r.key); return endingKey(run.snapshots.at(-1)!.output, run.outcome); });
      if (complete) for (const k of shown) expect(all.map((e) => e.key)).toContain(k);
      // A set of runs called "Valid runs" promises that there are no others.
      if (s.runs?.legend === "Valid runs") expect(complete && new Set(shown)).toEqual(new Set(all.map((e) => e.key)));
    }
  });
  test("every step has something to say", () => {
    for (const x of sessions) for (const t of x.says) expect(t).toMatch(/^[`A-Z0-9“].*\.$/);
  });
  test("a rule is explained once in a run, and never repeats the sentence above it", () => {
    for (const x of sessions) {
      const told = x.whys.filter(Boolean);
      expect(new Set(told).size).toBe(told.length);
      x.whys.forEach((why, i) => { if (why) expect(why).not.toBe(x.says[i]); });
    }
  });
  test("every rule it promises comes up in some run", () => {
    const told = new Set(sessions.flatMap((x) => x.whys));
    for (const r of s.explains ?? []) expect(told, r).toContain(rules[r]);
  });
});

describe("the unbuffered lesson tells the truth", () => {
  test("somebody waits in every unbuffered run, and nobody has to with a buffer", () => {
    const waits = (buffer: string, first: string) => events(loadSession(scenarios.handoff, { buffer }, first)).includes("block");
    expect([waits("0", "main"), waits("0", "worker"), waits("1", "main"), waits("1", "worker")]).toEqual([true, true, true, false]);
  });
  test("the message may or may not be printed", () => {
    expect(loadSession(scenarios.promise, {}).runs.map((r) => r.key)).toEqual(["", "got ping"]);
  });
  test("the mistake is a goroutine waiting on itself, and the fix always prints 42", () => {
    const broken = loadSession(scenarios.mistake, { version: "broken" });
    expect(broken.run.outcome.kind).toBe("deadlock");
    expect(broken.cycle).toEqual([{ g: 0, on: "ch", kind: "send", needs: [{ g: 0, at: "recv" }] }]);
    const fixed = loadSession(scenarios.mistake, { version: "fixed" });
    expect(fixed.runs).toHaveLength(1);
    expect(fixed.run.snapshots.at(-1)!.output).toEqual(["42"]);
  });
});

describe("each mistake goes wrong, and its fix doesn’t", () => {
  const end = (id: keyof typeof scenarios, params: Record<string, string>, run?: string) => {
    const x = loadSession(scenarios[id], params, run);
    const last = x.run.snapshots.at(-1)!;
    return { kind: x.run.outcome.kind, output: last.output, left: last.goroutines.filter((g) => g.status === "stopped").map((g) => g.name), says: x.says.at(-1), raced: x.run.snapshots.some(({ event: e }) => (e.type === "read" || e.type === "write") && e.race) };
  };
  const [broken, fixed] = [{ version: "broken" }, { version: "fixed" }];

  test("sleeping is a guess, a WaitGroup isn’t", () => {
    expect(end("sleepy", broken)).toMatchObject({ output: ["bye"], left: ["saver"] });
    expect(end("sleepy", fixed)).toMatchObject({ output: ["saved", "bye"], left: [] });
  });
  test("adding inside the goroutine can be too late", () => {
    expect(end("late-add", broken)).toMatchObject({ output: ["all done"], left: ["task 1", "task 2"] });
    expect(end("late-add", fixed)).toMatchObject({ output: ["task 1", "task 2", "all done"], left: [] });
  });
  test("channels: overfull, never closed, closed early, closed twice", () => {
    expect(end("overflow", broken).kind).toBe("deadlock");
    expect(end("overflow", fixed)).toMatchObject({ kind: "exit", output: ["first", "second"] });
    expect(end("bad-close", { version: "never" }).kind).toBe("deadlock");
    expect(end("bad-close", { version: "early" }).kind).toBe("panic");
    expect(end("bad-close", fixed)).toMatchObject({ kind: "exit", left: [] });
    expect(["send", "close", "quiet"].map((r) => end("double-close", broken, r).kind)).toEqual(["panic", "panic", "exit"]);
    expect(end("double-close", fixed)).toMatchObject({ kind: "exit", output: ["news", "sports"] });
    for (const id of ["results", "broken-pipe"] as const) expect([end(id, broken).kind, end(id, fixed).kind]).toEqual(["deadlock", "exit"]);
  });
  test("a plain break never leaves the loop", () => {
    expect(end("deaf-break", broken).kind).toBe("running");
    expect(end("deaf-break", fixed)).toMatchObject({ kind: "exit", output: ["stopping"] });
  });
  test("an update is lost without a lock, or with half of one", () => {
    expect(end("lost", {}, "lost")).toMatchObject({ output: ["1"], raced: true });
    expect(end("lost", {}, "lucky")).toMatchObject({ output: ["2"], raced: true });
    expect(end("half-lock", broken)).toMatchObject({ output: ["1"], raced: true });
    for (const x of [end("locked", {}), end("half-lock", fixed)]) expect(x).toMatchObject({ output: ["2"], raced: false });
  });
  test("locks in opposite order can trap both, and main with them", () => {
    const x = loadSession(scenarios["two-locks"], broken, "collide");
    expect(x.waits.map((w) => w.on)).toEqual(["wg", "b", "a"]);
    expect(x.cycle?.map((w) => [w.g, w.on])).toEqual([[1, "b"], [2, "a"]]);
    expect(endings(scenarios["two-locks"].build(fixed)).endings.every((e) => e.outcome.kind === "exit")).toBe(true);
  });
  test("goroutines that nobody receives from or that don’t listen are left behind", () => {
    expect(end("leak", broken).left).toEqual(["slow"]);
    expect(end("leak", fixed).left).toEqual([]);
    expect(end("deaf", broken).left).toEqual(["gen"]);
    expect(end("deaf", fixed)).toMatchObject({ left: [], output: ["1", "gen stops", "main is done"] });
    expect(end("cancel", {}).left).toEqual([]);
  });
  test("the pool takes as long as the question says", () => {
    const time = (workers: string) => loadSession(scenarios.pool, { workers }).run.snapshots.at(-1)!.now;
    expect(["1", "2", "3"].map(time)).toEqual([400, 200, 200]);
  });
});

describe("playback", () => {
  const start = () => createPlayer(scenarios.handoff);

  test("stops at an unanswered question and does not go past it", () => {
    const p = start();
    const { gate } = p.getState().session;
    p.getState().play();
    for (let i = 0; i < gate; i++) p.getState().advance();
    // The step's own explanation is readable first. Only then does the question open.
    expect(p.getState()).toMatchObject({ index: gate, playing: true, asking: false });
    for (let i = 0; i < 20; i++) p.getState().advance();
    expect(p.getState()).toMatchObject({ index: gate, playing: false, asking: true });
    p.getState().seek(gate - 1);
    expect(p.getState().asking).toBe(false);
    p.getState().seek(99);
    expect(p.getState()).toMatchObject({ index: gate, asking: true });
    p.getState().play();
    expect(p.getState().playing).toBe(false);
  });
  test("answering explains, then revealing plays on to the end", () => {
    const p = start();
    p.getState().seek(99);
    p.getState().answer(0);
    expect(p.getState().asking).toBe(true);
    p.getState().reveal();
    expect(p.getState().asking).toBe(false);
    for (let i = 0; i < 20; i++) p.getState().advance();
    expect(p.getState()).toMatchObject({ index: reach(p.getState()), playing: false });
    p.getState().play();
    expect(p.getState()).toMatchObject({ index: 0, playing: true });
  });
  test("skipping counts as answered, and an answered question is not asked again", () => {
    const p = start();
    p.getState().seek(99);
    p.getState().reveal();
    p.getState().setRun("worker");
    expect(p.getState().asking).toBe(true);
    p.getState().setRun("main");
    expect(p.getState()).toMatchObject({ index: 0, playing: false });
    p.getState().seek(99);
    expect(p.getState().index).toBe(p.getState().session.run.snapshots.length - 1);
  });
  test("changing a setting keeps the chosen ordering", () => {
    const p = start();
    p.getState().setRun("worker");
    p.getState().setParam("buffer", "1");
    expect(p.getState().session).toMatchObject({ runKey: "worker", params: { buffer: "1" } });
  });
});
