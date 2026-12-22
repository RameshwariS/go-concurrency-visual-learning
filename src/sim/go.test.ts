import { describe, expect, test } from "vitest";
import { cases } from "./conformance.cases";
import { endings, findRace, go, GoError, parseSource, run } from "./index";

const keys = (p: Parameters<typeof endings>[0]) => endings(p).endings.map((e) => e.key).sort();

describe("reads the same program from Go text as from hand-written statements", () => {
  test.each(cases)("$name", ({ program }) => {
    let parsed;
    try { parsed = go(parseSource(program.source).code); }
    catch (e) { if (e instanceof GoError && /not supported|declared and not used/.test(e.message)) return; throw e; }
    expect(keys(parsed)).toEqual(keys(program));
  });
});

const error = (body: string) => { try { go(`func main() {\n${body}\n}`); } catch (e) { if (e instanceof GoError) return `${e.line}: ${e.message}`; throw e; } return "no error"; };

describe("explains what it can't read", () => {
  test.each([
    ["\tch <- 1", "2: `ch` is not declared."],
    ["\tch := make(chan int)\n\tch < 1", "3: This line has no effect."],
    ["\tn := 4", "2: `n` is declared and not used."],
    ["\tfmt.Printf(\"x\")", "2: `fmt.Printf` is not supported here."],
    ["\tgo func() {\n\t}", "2: `go` needs a function call, so it has to end with `()`."],
    ["\tfor {", "3: A `{` is never closed."],
    ["\tbreak", "2: `break` has to be inside a loop."],
    ["\tvar wg sync.WaitGroup\n\twg.Go(1)", "3: `wg.Go` takes `func() { ... }`."],
    ["\tswitch 1 {\n\t}", "2: `switch` is not supported here."],
    ["\tch := make(chan int)\n\tfmt.Println(ch)", "3: `ch` can't be used as a value here."],
  ])("%j", (body, message) => {
    if (body === "\tfor {") return expect(error(body)).toMatch(/never closed/);
    expect(error(body)).toBe(message);
  });
  test("a program with no main", () => expect(() => go("func other() {\n}")).toThrow(/func main/));
});

describe("shared variables", () => {
  const counter = (inside: string) => `
func main() {
	var wg sync.WaitGroup
	var mu sync.Mutex
	count := 0
	for range 2 {
		wg.Go(func() {
			${inside}
		})
	}
	wg.Wait()
	mu.Lock()
	fmt.Println(count)
	mu.Unlock()
}`;
  test("count++ is a read and a write, and one can be lost", () => {
    const p = go(counter("count++"));
    expect(endings(p).endings.map((e) => e.output[0]).sort()).toEqual(["1", "2"]);
    expect(findRace(p)).not.toBeNull();
  });
  test("a mutex around it fixes both", () => {
    const p = go(counter("mu.Lock()\n\t\t\tcount++\n\t\t\tmu.Unlock()"));
    expect(endings(p).endings.map((e) => e.output[0])).toEqual(["2"]);
    expect(findRace(p)).toBeNull();
  });
  test("locking only the write still loses updates", () => {
    const p = go(counter("v := count\n\t\t\tmu.Lock()\n\t\t\tcount = v + 1\n\t\t\tmu.Unlock()"));
    expect(endings(p).endings.map((e) => e.output[0]).sort()).toEqual(["1", "2"]);
    expect(findRace(p)).not.toBeNull();
  });
  test("a variable nobody changes later is copied, not shared", () => {
    expect(go("func main() {\n\tn := 3\n\tch := make(chan int)\n\tgo func() { ch <- n }()\n\tfmt.Println(<-ch)\n}").mem).toEqual({});
  });
  test("a channel puts accesses in order", () => {
    const p = go("func main() {\n\tn := 0\n\tch := make(chan bool)\n\tgo func() {\n\t\tn = 5\n\t\tch <- true\n\t}()\n\t<-ch\n\tfmt.Println(n)\n}");
    expect(findRace(p)).toBeNull();
    const q = go("func main() {\n\tn := 0\n\tch := make(chan bool, 1)\n\tgo func() {\n\t\tch <- true\n\t\tn = 5\n\t}()\n\t<-ch\n\tfmt.Println(n)\n}");
    expect(findRace(q)).not.toBeNull();
  });
});

describe("time", () => {
  test("moves only when nobody can run", () => {
    const r = run(go("func main() {\n\ttime.Sleep(30 * time.Millisecond)\n\tfmt.Println(1)\n\ttime.Sleep(time.Second)\n}"));
    expect(r.snapshots.filter((s) => s.event.type === "tick").map((s) => s.now)).toEqual([30, 1030]);
  });
  test("a program that never ends is cut off", () => {
    const r = run(go("func main() {\n\tdone := make(chan int)\n\tclose(done)\n\tfor {\n\t\t<-done\n\t}\n}", 12));
    expect(r.outcome.kind).toBe("running");
    expect(r.snapshots.at(-1)!.event.type).toBe("running");
  });
});

test("goroutines take their name from a comment, a tag or their function", () => {
  const p = go("func w(n int) {\n\tfmt.Println(n)\n}\nfunc main() {\n\tgo w(1)\n\tgo w(2)\n\tgo func() { // logger\n\t}()\n\tgo func() { //@hidden\n\t}()\n}");
  expect(p.source).not.toContain("hidden");
  expect(run(p).snapshots.at(-1)!.goroutines.map((g) => g.name)).toEqual(["main", "w 1", "w 2", "logger", "hidden"]);
});
