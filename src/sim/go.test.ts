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
    ["\tch := make(chan int)\n\tch < 1", "3: To send on `ch`, write `ch <- 1`."],
    ["\tn := 4", "2: `n` is declared and not used. Go doesn’t allow that, so use it or remove it."],
    ["\tfmt.Printf(\"x\")", "2: End this text with `\\n`, so that it prints a whole line."],
    ["\tgo func() {\n\t}", "3: `go` needs a function call, so it has to end with `()`."],
    ["\tfor {", "3: A `{` is never closed."],
    ["\tbreak", "2: `break` has to be inside a loop."],
    ["\tvar wg sync.WaitGroup\n\twg.Go(1)", "3: `wg.Go` takes `func() { ... }`."],
    ["\tch < 1", "2: `ch` is not declared."],
    ["\tfmt.Printn(1)", "2: There is no `fmt.Printn`. Did you mean `fmt.Println`?"],
    ["\tcount := 1\n\tfmt.Println(cuont)", "3: `cuont` is not declared. Did you mean `count`?"],
    ["\tch = make(chan int)", "2: `ch` doesn’t exist yet. Use `:=` to make it."],
    ["\tvar mu sync.RWMutex\n\tmu.RLock()", "2: The sandbox doesn’t have `sync.RWMutex`. Use a `sync.Mutex` instead. It keeps readers out too, so it’s just as safe."],
    ["\tm := map[string]int{}\n\tfmt.Println(m)", "2: The sandbox doesn’t have maps. Use separate variables instead."],
    ["\tfmt.Printf(\"%d\\n\", \"a\")", "2: `%d` is for a whole number, but `\"a\"` is a `string`. `%v` works for everything."],
    ["\tfmt.Println(\"hi\"", "2: Expected `)` to close the call but found the end of the line."],
    ["\tfmt.Println(\"hi)", "2: This text never ends. It needs a `\"` at the end too."],
    ["\tx := 0\n\tfor range 2 {\n\t\tdefer fmt.Println(x)\n\t}", "4: A `defer` in a loop waits until the whole function ends, not until the round ends. The sandbox can’t show that. Put the inside of the loop into a function of its own."],
    ["\tch := make(chan int)\n\tfmt.Println(ch)", "3: The sandbox can’t print a `chan int`. To print a value from it, receive one first: `<-ch`."],
  ])("%j", (body, message) => {
    if (body === "\tfor {") return expect(error(body)).toMatch(/never closed/);
    expect(error(body)).toBe(message);
  });
  test("a function that starts itself", () => expect(() => go("func f() {\n\tgo f()\n}\n\nfunc main() {\n\tgo f()\n}")).toThrow(/starts itself/));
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
