import { describe, expect, test } from "vitest";
import { explore, findCycle, parseSource, run, waitGraph, type Program, type Run, type Stmt } from "./index";

/** Unit tests do not care about source lines, so tag one line with every label in use. */
function program(main: Stmt[], extra: Partial<Program> = {}): Program {
  const labels = new Set<string>();
  JSON.stringify(main, (k, v) => ((k === "at" || k === "end") && labels.add(v), v));
  return { source: `x //@${[...labels].join(",")}`, main, ...extra };
}
const make = (ch = "ch", cap = 0): Stmt => ({ do: "make", ch, cap, at: `make-${ch}` });
const send = (value: number, ch = "ch"): Stmt => ({ do: "send", ch, value, at: `send-${ch}` });
const recv = (into?: string, ch = "ch", ok?: string): Stmt => ({ do: "recv", ch, into, ok, at: `recv-${ch}` });
const close = (ch = "ch"): Stmt => ({ do: "close", ch, at: `close-${ch}` });
const go = (name: string, ...body: Stmt[]): Stmt => ({ do: "go", name, body, at: `go-${name}` });
const print = (...names: string[]): Stmt => ({ do: "print", value: (e) => names.map((n) => (n in e ? e[n] : n)).join(" "), at: "print" });
const types = (r: Run) => r.snapshots.map((s) => s.event.type);
const last = (r: Run) => r.snapshots.at(-1)!;
const outputs = (p: Program) => explore(p).variants.map((v) => last(v.run).output.join(",") + (v.run.outcome.kind === "exit" ? "" : ` ${v.run.outcome.kind}`)).sort();

describe("unbuffered channels", () => {
  const p = program([make(), go("w", send(42)), recv("v"), print("v")]);

  test("whoever arrives first waits, and the value passes straight across", () => {
    const r = run(p); // main keeps going until it blocks
    expect(types(r)).toEqual(["start", "make", "spawn", "block", "meet", "pass", "end", "print", "exit"]);
    const [meet, pass] = [r.snapshots[4], r.snapshots[5]];
    expect(meet.goroutines[1].hand?.value).toBe(42);
    expect(meet.goroutines[0].hand).toBeNull();
    expect(pass.goroutines[1].hand).toBeNull();
    expect(pass.goroutines[0].hand?.id).toBe(meet.goroutines[1].hand?.id);
    expect(r.snapshots.every((s) => !s.channels.ch || s.channels.ch.buffer.length === 0)).toBe(true);
  });

  test("the sender waits when it arrives first", () => {
    const r = run(p, { picks: [1] });
    const blocked = r.snapshots.find((s) => s.event.type === "block")!;
    expect(blocked.goroutines[1]).toMatchObject({ status: "blocked", wait: { kind: "send", on: ["ch"] } });
    expect(last(r).output).toEqual(["42"]);
  });

  test("in every ordering somebody waits, and the output is the same", () => {
    const x = explore(p, { key: (t) => t.events.filter((e) => e.type === "block").map((e) => e.g).join() });
    expect(x.complete).toBe(true);
    expect(x.variants.map((v) => v.key).sort()).toEqual(["0", "1"]);
    expect(outputs(p)).toEqual(["42"]);
  });

  test("waiting goroutines are served in arrival order", () => {
    const r = run(program([make(), go("a", send(1)), go("b", send(2)), recv("x"), recv("y"), print("x", "y")]), { picks: [0, 2, 1] });
    expect(last(r).output).toEqual(["2 1"]);
  });
});

describe("buffered channels", () => {
  test("sends do not wait while there is room, and values come out in order", () => {
    const r = run(program([make("ch", 2), send(1), send(2), recv("a"), recv("b"), print("a", "b")]));
    expect(types(r)).not.toContain("block");
    expect(last(r).output).toEqual(["1 2"]);
  });

  test("a full buffer blocks the sender, and a receive moves its value in", () => {
    const r = run(program([make("ch", 1), go("w", send(1), send(2)), recv("a"), recv("b"), print("a", "b")]), { picks: [1, 1] });
    const at = types(r);
    const take = at.indexOf("take");
    expect(at.slice(take - 1, take + 2)).toEqual(["block", "take", "put"]);
    expect(r.snapshots[take + 1]).toMatchObject({ event: { woke: true }, channels: { ch: { buffer: [{ value: 2 }], senders: [] } } });
    expect(last(r).output).toEqual(["1 2"]);
  });

  test("a receiver that is already waiting gets the value directly", () => {
    const r = run(program([make("ch", 1), go("w", send(1)), recv("a")]));
    expect(types(r)).toContain("pass");
    expect(types(r)).not.toContain("put");
  });
});

describe("closed channels", () => {
  test("buffered values drain first, then receives return zero and false", () => {
    const r = run(program([make("ch", 2), send(7), close(), recv("a", "ch", "ok1"), recv("b", "ch", "ok2"), print("a", "ok1", "b", "ok2")]));
    expect(last(r).output).toEqual(["7 true 0 false"]);
  });

  test("closing wakes every waiting receiver", () => {
    const r = run(program([make(), go("a", recv("v")), go("b", recv("v")), close()]), { picks: [1, 2] });
    expect(r.snapshots.find((s) => s.event.type === "close")!.event).toMatchObject({ woke: [1, 2] });
    expect(types(r).filter((t) => t === "zero")).toHaveLength(2);
  });

  test("a sender that is waiting when the channel closes panics, unless main exits first", () => {
    const p = program([make(), go("w", send(1)), close()]);
    expect(outputs(p)).toEqual(["", " panic"]);
    expect(run(p, { picks: [1, 1] }).outcome).toMatchObject({ kind: "panic", message: "panic: send on closed channel", trace: "goroutine 2 [running]:" });
  });

  test.each([
    ["send on closed channel", [make(), close(), send(1)]],
    ["close of closed channel", [make(), close(), close()]],
    ["close of nil channel", [{ do: "nil", ch: "ch", at: "nil" } as Stmt, close()]],
  ])("panics: %s", (message, main) => {
    expect(run(program(main)).outcome).toMatchObject({ kind: "panic", code: 2, message: `panic: ${message}` });
  });

  test("range receives until the channel is closed and empty", () => {
    const p = program([
      make(), go("w", { do: "repeat", times: 3, as: "i", body: [{ do: "send", ch: "ch", value: (e) => e.i, at: "send" }] }, close()),
      { do: "range", ch: "ch", into: "v", body: [print("v")], at: "range" }, print("done"),
    ]);
    expect(outputs(p)).toEqual(["0,1,2,done"]);
  });
});

describe("nil channels", () => {
  const nil: Stmt = { do: "nil", ch: "ch", at: "nil" };
  test.each([["chan send (nil chan)", send(1)], ["chan receive (nil chan)", recv()]])("block forever: %s", (reason, op) => {
    expect(run(program([nil, op])).outcome).toMatchObject({ kind: "deadlock", trace: `goroutine 1 [${reason}]:` });
  });
  test("are never picked by a select", () => {
    const r = run(program([nil, make("b", 1), send(5, "b"), { do: "select", at: "select", cases: [{ recv: "ch", at: "c1" }, { recv: "b", into: "v", at: "c2" }] }, print("v")]));
    expect(last(r).output).toEqual(["5"]);
  });
});

describe("select", () => {
  const two = (d?: boolean): Stmt => ({
    do: "select", at: "select",
    cases: [{ recv: "a", into: "v", at: "ca", body: [print("a", "v")] }, { recv: "b", into: "v", at: "cb", body: [print("b", "v")] }],
    ...(d ? { default: { at: "default", body: [print("none")] } } : {}),
  });
  test("either ready case can win", () => {
    const x = explore(program([make("a", 1), make("b", 1), send(1, "a"), send(2, "b"), two()]));
    expect(x.variants.map((v) => last(v.run).output[0]).sort()).toEqual(["a 1", "b 2"]);
  });
  test("default runs only when nothing is ready", () => {
    expect(outputs(program([make("a"), make("b"), two(true)]))).toEqual(["none"]);
    expect(outputs(program([make("a", 1), make("b"), send(1, "a"), two(true)]))).toEqual(["a 1"]);
  });
  test("a waiting select wakes on the first case to become ready and leaves the other queue", () => {
    const r = run(program([make("a"), make("b"), go("w", send(9, "b")), two()]));
    expect(last(r).output).toEqual(["b 9"]);
    expect(last(r).channels.a.receivers).toEqual([]);
  });
  test("a waiting select panics if its send channel closes, even when another case becomes ready", () => {
    const r = run(program([
      make("a"), make("b", 1),
      go("w", { do: "select", at: "select", cases: [{ recv: "b", at: "cb" }, { send: "a", value: 1, at: "ca" }] }),
      close("a"), send(2, "b"), make("never"), recv("x", "never"),
    ]), { picks: [1, 0, 0, 0] });
    expect(r.outcome).toMatchObject({ kind: "panic", message: "panic: send on closed channel" });
  });
  test("an empty select waits forever", () => {
    expect(run(program([{ do: "select", cases: [], at: "select" }])).outcome).toMatchObject({ kind: "deadlock", trace: "goroutine 1 [select (no cases)]:" });
  });
});

describe("how programs end", () => {
  test("main returning stops everyone else", () => {
    const r = run(program([make(), go("w", send(1))]), { picks: [1] });
    expect(r.outcome).toEqual({ kind: "exit", code: 0, stopped: [1] });
    expect(last(r).goroutines[1].status).toBe("stopped");
  });
  test("a stuck goroutine is only a deadlock once everyone is stuck", () => {
    const r = run(program([make("a"), make("b"), go("w", recv("x", "a")), go("ok", send(1, "b")), recv("y", "b"), print("y")]), { picks: [1] });
    expect(r.outcome.kind).toBe("exit");
  });
});

describe("WaitGroup and Mutex", () => {
  const worker = (n: string): Stmt => ({ do: "go", name: n, wg: "wg", body: [print(n)], at: "go", end: "end" });
  const wait: Stmt = { do: "wg.wait", wg: "wg", at: "wait" };
  test("Wait returns only after every wg.Go function has", () => {
    expect(outputs(program([worker("a"), worker("b"), wait, print("done")]))).toEqual(["a,b,done", "b,a,done"]);
  });
  test("a counter below zero panics", () => {
    expect(run(program([{ do: "wg.done", wg: "wg", at: "done" }])).outcome).toMatchObject({ message: "panic: sync: negative WaitGroup counter" });
  });
  const add: Stmt[] = [{ do: "read", mem: "n", into: "x", at: "read" }, { do: "write", mem: "n", value: (e) => Number(e.x) + 1, at: "write" }];
  const lock: Stmt = { do: "lock", mu: "mu", at: "lock" };
  const unlock: Stmt = { do: "unlock", mu: "mu", at: "unlock" };
  const counter = (body: Stmt[]) => program([
    { do: "go", name: "a", wg: "wg", body, at: "go", end: "end" }, { do: "go", name: "b", wg: "wg", body, at: "go", end: "end" },
    wait, { do: "read", mem: "n", into: "n", at: "r" }, print("n"),
  ], { mem: { n: 0 } });
  test("an unguarded counter can lose an update", () => expect(outputs(counter(add))).toEqual(["1", "2"]));
  test("a mutex makes it correct in every ordering", () => expect(outputs(counter([lock, ...add, unlock]))).toEqual(["2"]));
  test("unlocking twice is fatal", () => {
    expect(run(program([lock, unlock, unlock])).outcome).toMatchObject({ message: "fatal error: sync: unlock of unlocked mutex" });
  });
});

describe("snapshots", () => {
  const p = program([make(), go("w", send(42)), recv("v"), print("v")]);
  test("the same picks always give the same run", () => expect(run(p, { picks: [1] })).toEqual(run(p, { picks: [1] })));
  test("later steps never change earlier snapshots", () => {
    const r = run(p);
    expect(r.snapshots[0].goroutines).toHaveLength(1);
    expect(r.snapshots[0].channels).toEqual({});
    expect(r.snapshots.map((s) => s.index)).toEqual(r.snapshots.map((_, i) => i));
  });
  test("only the last snapshot has an outcome", () => {
    expect(run(p).snapshots.map((s) => !!s.outcome).indexOf(true)).toBe(run(p).snapshots.length - 1);
  });
  test("every variant found can be replayed from its picks", () => {
    for (const v of explore(p, { key: (t) => JSON.stringify(t.events) }).variants) {
      expect(run(p, { picks: v.run.choices.map((c) => c.picked) })).toEqual(v.run);
    }
  });
});

describe("who waits on whom", () => {
  test("a goroutine can wait on itself", () => {
    const p = program([make(), send(42), recv()]);
    const edges = waitGraph(p, last(run(p)));
    expect(edges).toEqual([{ g: 0, on: "ch", kind: "send", needs: [{ g: 0, at: "recv-ch" }] }]);
    expect(findCycle(edges)).toEqual(edges);
  });
  test("two goroutines can wait on each other", () => {
    const p = program([make("a"), make("b"), go("w", send(2, "b"), recv("x", "a")), send(1, "a"), recv("y", "b")]);
    expect(findCycle(waitGraph(p, last(run(p))))?.map((e) => [e.g, e.on])).toEqual([[0, "a"], [1, "b"]]);
  });
  test("there is no cycle when nobody could ever help", () => {
    const p = program([make(), recv()]);
    const edges = waitGraph(p, last(run(p)));
    expect(edges[0].needs).toEqual([]);
    expect(findCycle(edges)).toBeNull();
  });
});

describe("source labels", () => {
  test("tags are removed and mapped to line numbers", () => {
    expect(parseSource("a //@x\n\tb //@y,z\nc")).toEqual({ code: "a\n\tb\nc", lines: ["a", "\tb", "c"], at: { x: 1, y: 2, z: 2 } });
  });
  test("mistakes are caught", () => {
    expect(() => parseSource("a //@x\nb //@x")).toThrow(/lines 1 and 2/);
    expect(() => run({ source: "a //@x", main: [{ do: "close", ch: "c", at: "typo" }] })).toThrow(/typo/);
  });
});
