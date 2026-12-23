import { describe, expect, test } from "vitest";
import { carrotProgram } from "@/scenarios/unbuffered";
import { go, run } from "@/sim";
import { after, ERROR, LINE, next, say, stateOf, type Round, type Who } from "./handoff";

/** Plays a round to the end, and notes what each gopher is doing on every beat. */
function play(order: Who[], alone = false) {
  let round: Round = { alone, order: [], beat: 0 };
  const seen: string[] = [];
  for (const who of order) {
    round = { ...round, order: [...round.order, who] };
    for (let n; (n = next(round)); ) { round = { ...round, beat: n.beat }; seen.push(`main ${stateOf(round, "main")}, worker ${stateOf(round, "worker")}`); }
  }
  return { round, seen };
}
/** The same program in the simulator, with one goroutine always going first. */
const real = (first: Who, alone = false) => run(go(carrotProgram(alone)), { plan: (ready) => (ready.includes(first) ? first : ready[0]) });
const slept = (r: ReturnType<typeof real>) => r.snapshots.flatMap(({ event: e, goroutines }) => (e.type === "block" ? [goroutines[e.g].name] : []));

describe("the two gophers do what the program does", () => {
  for (const first of ["main", "worker"] as const) test(`${first} goes first, so ${first} waits`, () => {
    const second = first === "main" ? "worker" : "main";
    const { round, seen } = play([first, second]);
    expect(seen[0]).toContain(`${first} waiting`);
    expect(seen.join()).not.toContain(`${second} waiting`);
    expect(seen.at(-1)).toBe("main finished, worker finished");
    expect(say(round)).toContain(first === "main" ? "`main` had to wait" : "the worker had to wait");
    const r = real(first);
    expect(slept(r)).toEqual([first]);
    expect(r.outcome.kind).toBe("exit");
    expect(r.snapshots.at(-1)!.output).toEqual(["got a carrot"]);
  });

  test("without the worker, main never wakes up", () => {
    const { round, seen } = play(["main"], true);
    expect(seen).toEqual(["main waiting, worker ready", "main stuck, worker ready"]);
    expect(say(round)).toContain("deadlock");
    const r = real("main", true);
    expect(slept(r)).toEqual(["main"]);
    expect(r.outcome.kind).toBe("deadlock");
    expect(ERROR).toContain("all goroutines are asleep");
  });

  test("the lines under the gophers are in the program", () => { for (const line of Object.values(LINE)) expect(carrotProgram()).toContain(line); });
});

test("it's the visitor's turn until somebody is sent", () => {
  expect(next({ alone: false, order: [], beat: 0 })).toBeUndefined();
  expect(next({ alone: false, order: ["main"], beat: 1 })).toBeUndefined();
});

test("each round leads to something new, and then to the beginning", () => {
  const one = play(["worker", "main"]).round;
  expect(after(one, ["worker"])).toMatchObject({ alone: false, first: "main" });
  expect(after(play(["main", "worker"]).round, ["worker", "main"])).toMatchObject({ alone: true });
  expect(after(play(["main"], true).round, ["worker", "main"])).toMatchObject({ alone: false });
});
