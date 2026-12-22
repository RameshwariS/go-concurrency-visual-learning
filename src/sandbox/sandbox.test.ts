import { describe, expect, test } from "vitest";
import { combinations, defaults, loadSession } from "@/player/session";
import { scenarios } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";
import { endingKey, endings, go } from "@/sim";
import { color } from "./color";
import { examples } from "./examples";
import { fromHash, picksOf, plainGo, toHash } from "./link";
import { isProblem, MAX_GOROUTINES, nextUp, open, read, survey, wayOf } from "./open";
import { challenges } from "./challenges";
import { createBench, type Bench } from "./store";

const all = Object.values(scenarios) as Scenario[];
const opened = (code: string, picks?: number[]) => {
  const program = read(code);
  if (isProblem(program)) throw new Error(`${program.line}: ${program.message}`);
  const session = open(program, picks);
  if (isProblem(session)) throw new Error(session.message);
  return { program, session };
};
const words = (code: string) => { const r = read(code); return isProblem(r) ? r : open(r); };

describe("lesson programs open in the sandbox", () => {
  test.each(all.flatMap((s) => combinations(s).map((p) => [`${s.id} ${Object.values(p)}`, s, p] as const)))("%s", (_, s, p) => {
    const lesson = loadSession(s, p);
    const code = plainGo(lesson.program);
    const { session, program } = opened(code, picksOf(lesson.run));
    const names = (x: typeof session) => x.run.snapshots.at(-1)!.goroutines.map((g) => g.name);
    expect(names(session)).toEqual(names(lesson));
    if (lesson.program.steps) return;
    // The same order gives the same result, and the program can end in the same ways.
    expect(wayOf(session)).toBe(endingKey(lesson.run.snapshots.at(-1)!.output, lesson.run.outcome));
    expect(new Set(endings(program).endings.map((e) => e.key))).toEqual(new Set(endings(lesson.program).endings.map((e) => e.key)));
  });
});

test("a link brings back the code and the order", () => {
  const shared = { code: "func main() {\n\tfmt.Println(\"héllo → 世界\")\n}", picks: [1, 0, 12] };
  expect(fromHash(toHash(shared))).toEqual(shared);
  expect(fromHash(toHash({ ...shared, picks: [] }))).toEqual({ ...shared, picks: [] });
  for (const bad of ["", "#main", "#code=%%%", "#code=_w", "#code=abc&run=x"]) expect(fromHash(bad)).toBeNull();
});

test("coloring never changes the text", () => {
  for (const code of [...examples.map((e) => e.code), "", "\n\n", "func main() {\n\ts := \"open\n\t§ `raw", "a\tb  \n  // note\n"])
    expect(color(code, ["ch"]).map((l) => l.map(([t]) => t).join("")).join("\n")).toBe(code);
});

describe("examples", () => {
  test.each(examples.map((e) => [e.name, e.code]))("%s runs", (_, code) => { expect(survey(opened(code).program).complete).toBe(true); });
  test("the philosophers can deadlock", () => {
    const { ways } = survey(opened(examples[1].code).program);
    expect(ways.filter((w) => w.outcome.kind === "deadlock")).toHaveLength(1);
    expect(ways).toHaveLength(7);
  });
  test("a data race is found and can be replayed", () => {
    const { program } = opened(examples.find((e) => e.name === "Lost update")!.code);
    const { race } = survey(program);
    expect(race?.mem).toBe("count");
    const { session } = opened(program.source, race!.picks);
    expect(session.run.snapshots.some((s) => "race" in s.event && s.event.race)).toBe(true);
  });
});

describe("choosing who runs next", () => {
  test("every choice can be taken, and leads to that goroutine", () => {
    for (const { code } of examples) {
      const { program, session } = opened(code);
      session.run.snapshots.forEach((_, i) => {
        for (const { at, options, kind } of nextUp(session, i)) {
          expect(options.filter((o) => o.picked)).toHaveLength(1);
          for (const o of options) {
            const other = open(program, [...picksOf(session.run).slice(0, at), o.value]);
            if (isProblem(other)) throw new Error(other.message);
            expect(other.run.choices[at].picked).toBe(o.value);
            // Nothing before the choice changes.
            expect(other.run.snapshots.slice(0, i + 1).map((s) => s.event)).toEqual(session.run.snapshots.slice(0, i + 1).map((s) => s.event));
            const e = other.run.snapshots[i + 1].event;
            if (kind === "goroutine") expect("g" in e ? [e.g, ...(e.type === "pass" ? [e.from, e.to] : [])] : []).toContain(o.value);
          }
        }
      });
    }
  });
  test("a select shows its cases as written", () => {
    const { session } = opened(plainGo(scenarios.tie.build({})));
    const cases = session.run.snapshots.flatMap((_, i) => nextUp(session, i)).filter((n) => n.kind === "case");
    expect(cases.map((c) => c.options.map((o) => o.label))).toEqual([["msg := <-a", "msg := <-b"]]);
  });
  test("choosing in the store moves one step on", () => {
    const store = createBench();
    const s = () => store.getState();
    const at = s().session.run.snapshots.findIndex((_, i) => nextUp(s().session, i).length > 0);
    s().seek(at);
    const [choice] = nextUp(s().session, at);
    const other = choice.options.find((o) => !o.picked)!;
    s().choose(choice.at, other.value);
    expect(s().index).toBe(at + 1);
    expect(s().session.run.choices[choice.at].picked).toBe(other.value);
  });
});

describe("problems are explained", () => {
  test("lines are counted from the top of the text, blank lines included", () => {
    expect(words("\n\nfunc main() {\n\tx <- 1\n}")).toMatchObject({ line: 4, message: "`x` is not declared." });
    const { program } = opened("\n\nfunc main() {\n\tfmt.Println(1)\n}");
    expect(Object.values(program.at!)).toContain(4);
  });
  test("too many goroutines", () => {
    expect(words("func main() {\n\tfor range 9 {\n\t\tgo func() {\n\t\t\tfmt.Println(1)\n\t\t}()\n\t}\n}")).toMatchObject({ message: expect.stringContaining(`${MAX_GOROUTINES} goroutines, and this program starts 10`) });
  });
  test("a buffer that doesn’t fit", () => { expect(words("func main() {\n\tch := make(chan int, 1000)\n\tch <- 1\n}")).toMatchObject({ message: expect.stringContaining("1000") }); });
  test("a loop that does nothing", () => { expect(words("func main() {\n\tfor {\n\t}\n}")).toMatchObject({ message: expect.stringContaining("loops without doing anything") }); });
  test("a program without an end stops after a while, and says so", () => {
    const { session } = opened("func main() {\n\tfor {\n\t\tfmt.Println(1)\n\t}\n}");
    expect(session.says.at(-1)).toMatch(/200 steps/);
  });
  test("a link with picks that don’t fit still opens", () => { expect(opened(examples[0].code, [9, 9]).session.run.outcome.kind).toBe("exit"); });
  test.each(["", "func", "func main() {", "func main() }", "package", "func main() {\n\tch := make(chan int, -1)\n}", "func main() {\n\tgo\n}", "func main() {\n\tselect {\n}", "}}}}", "func main() {\n\tfor i := range ch {\n\t}\n}", "func main() {\n\tvar wg sync.WaitGroup\n\twg.Done()\n}", "func main() {\n\tselect {}\n}"])("half-written code never crashes: %j", (code) => { expect(() => words(code)).not.toThrow(); });
});

test("cutting an example off at any point never crashes", () => {
  for (const { code } of examples) for (let i = 0; i < code.length; i += 7) { expect(() => words(code.slice(0, i))).not.toThrow(); expect(() => words(code.slice(0, i) + code.slice(i + 5))).not.toThrow(); }
});

test("names in comments are the ones the lessons use", () => {
  expect(plainGo(go("func main() {\n\tgo func() { //@worker\n\t\tfmt.Println(1)\n\t}()\n}"))).toContain("go func() { // worker");
  expect(defaults(scenarios.handoff)).toEqual({ buffer: "0" });
});

describe("drafts", () => {
  const mine = "func main() {\n\tfmt.Println(\"mine\")\n}";
  const broken = mine.replace("Println", "Printn");
  const type = (s: Bench, text: string) => { s.edit(text); s.check(); };

  test("a challenge keeps its own draft, and your program stays in reach", () => {
    const store = createBench();
    const s = () => store.getState();
    type(s(), mine);
    s().take("room");
    expect(s()).toMatchObject({ challenge: "room", text: challenges.find((c) => c.id === "room")!.code, mine, problem: null });
    type(s(), broken);
    s().take("close");
    expect(s()).toMatchObject({ challenge: "close", mine, problem: null });
    s().take("room");
    expect(s()).toMatchObject({ challenge: "room", text: broken, mine });
    s().load({ code: s().mine!, picks: [] });
    expect(s()).toMatchObject({ challenge: null, text: mine, mine: null, replaced: null });
  });
  test("a draft with a mistake shows its own last version that worked", () => {
    const store = createBench();
    const s = () => store.getState();
    s().take("meet");
    type(s(), s().text.replace("hi", "hey"));
    const { source } = s().program;
    type(s(), s().text.replace("Println", "Printn"));
    s().take("close");
    s().take("meet");
    expect(s().problem).toMatchObject({ line: 5, fix: { label: expect.stringContaining("Println") } });
    expect(s().program.source).toBe(source);
  });
  test("starting over can be taken back, but swapping the answer in and out leaves nothing to bring back", () => {
    const store = createBench();
    const s = () => store.getState();
    const c = challenges.find((c) => c.id === "stage")!;
    s().take("stage");
    type(s(), mine);
    s().swap(c.code);
    expect(s()).toMatchObject({ text: c.code, replaced: { text: mine, challenge: "stage" } });
    s().undo();
    expect(s()).toMatchObject({ text: mine, challenge: "stage", replaced: null });
    s().swap(c.answer);
    s().swap(c.code);
    expect(s().replaced).toBeNull();
  });
  test("the store remembers whether the answer was asked for", () => {
    const store = createBench();
    const s = () => store.getState();
    const { code, answer } = challenges.find((c) => c.id === "merge")!;
    s().take("merge");
    type(s(), answer);
    expect(s().shown).toBe(false);
    s().swap(answer);
    s().take("wait");
    expect(s().shown).toBe(false);
    s().take("merge");
    expect(s()).toMatchObject({ text: answer, shown: true });
    s().swap(code);
    expect(s().shown).toBe(false);
  });
  test("an example picked during a challenge doesn’t cost you your program", () => {
    const store = createBench();
    const s = () => store.getState();
    type(s(), mine);
    s().take("wait");
    s().load({ code: examples[1].code, picks: [] }, true);
    expect(s()).toMatchObject({ text: examples[1].code, challenge: null, replaced: { text: mine, challenge: null } });
    s().undo();
    expect(s().text).toBe(mine);
  });
});
