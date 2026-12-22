import { GoError, parseGo, type Ex, type Fn, type Param, type St } from "./go-syntax";
import type { Env, Expr, Label, Program, SelectCase, Stmt, Val } from "./types";

export { GoError } from "./go-syntax";

type Kind = "value" | "chan" | "wg" | "mutex" | "ctx" | "cancel" | "list";

/** One declared name. `ctx` is the goroutine body it belongs to. */
interface Sym {
  kind: Kind;
  name: string;
  /** Name inside the engine. It differs from `name` when two declarations share a name. */
  key: string;
  body: number;
  line: number;
  used: boolean;
  captured: boolean;
  mutated: boolean;
  constant?: Val;
  zero?: Val;
  list?: Ex[];
  /** For a context and its cancel function: the Done channel. */
  done?: string;
  timeout?: boolean;
  cancelled?: boolean;
  /** A time.Duration. Go prints these with a unit, so printing one is refused. */
  duration?: boolean;
}
type Scope = { names: Map<string, Sym>; up?: Scope };
/** Syntax nodes get their symbols attached by the first pass. */
type Bound<T> = T & { sym?: Sym; syms?: (Sym | undefined)[]; site?: Site };
interface Site { params: { sym: Sym; value: Ex }[]; body: St[]; end: number; fn?: string }

export interface GoProgram extends Program {
  /** Names in the source that refer to channels, for coloring. */
  channelNames: string[];
}

const ZERO: Record<string, Val> = { int: 0, string: "", bool: false, "struct{}": "{}", float64: 0 };
/** The argument of a call such as `time.Duration(n)`. */
const callTo = (e: Ex, of: string, name: string) => (e.k === "call" && e.fn.k === "path" && e.fn.of === of && e.fn.name === name && e.args.length === 1 ? e.args[0] : undefined);
const UNITS: Record<string, number> = { Nanosecond: 1e-6, Microsecond: 1e-3, Millisecond: 1, Second: 1000 };
const cache = new Map<string, GoProgram>();

/** Turns Go source into a Program. Throws a GoError that names the line when it can't. */
export function go(source: string, steps?: number): GoProgram {
  source = source.replace(/^\n+|\s+$/g, "");
  const id = `${steps}\n${source}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const made = { ...build(source), steps };
  if (cache.size > 200) cache.clear();
  cache.set(id, made);
  return made;
}

function build(tagged: string): GoProgram {
  // `//@name` names the goroutine that starts on that line, and is not shown.
  const tags = new Map<number, string>();
  const source = tagged.split("\n").map((l, i) => l.replace(/\s*\/\/@(.+)$/, (_, name: string) => { tags.set(i + 1, name.trim()); return ""; })).join("\n");
  const { fns, toks } = parseGo(source);
  const main = fns.find((f) => f.name === "main");
  if (!main) throw new GoError("There is no `func main()`.", 1);
  const fail = (message: string, line: number): never => { throw new GoError(message, line); };

  // Pass 1: find out what every name means, and which variables goroutines share.
  const taken = new Set<string>();
  const channelNames = new Set<string>();
  const all: Sym[] = [];
  let bodies = 0;
  const unique = (name: string) => { let key = name; for (let n = 2; taken.has(key); n++) key = `${name} ${n}`; taken.add(key); return key; };
  const declare = (scope: Scope, name: string, kind: Kind, body: number, line: number, more: Partial<Sym> = {}): Sym => {
    const sym: Sym = { kind, name, key: unique(name), body, line, used: false, captured: false, mutated: false, ...more };
    scope.names.set(name, sym);
    all.push(sym);
    if (kind === "chan" || kind === "ctx") channelNames.add(name);
    return sym;
  };
  const lookup = (scope: Scope | undefined, name: string): Sym | undefined => { for (; scope; scope = scope.up) { const s = scope.names.get(name); if (s) return s; } };
  const find = (scope: Scope, name: string, body: number, line: number): Sym => {
    const sym = lookup(scope, name) ?? fail(fns.some((f) => f.name === name) ? `\`${name}\` is a function. Start it with \`go ${name}(...)\`.` : `\`${name}\` is not declared.`, line);
    sym.used = true;
    if (sym.body !== body) sym.captured = true;
    return sym;
  };
  const kindOf = (type: string): Kind => (type.startsWith("chan ") ? "chan" : type === "sync.WaitGroup" ? "wg" : type === "sync.Mutex" ? "mutex" : type === "context.Context" ? "ctx" : type === "context.CancelFunc" ? "cancel" : "value");

  function bindSite(scope: Scope, call: Extract<Ex, { k: "call" }>, body: number): Site {
    const fn = call.fn;
    let params: Param[];
    let code: St[];
    let end: number;
    let name: string | undefined;
    let inner: Scope;
    if (fn.k === "func") { ({ params, end } = fn); code = fn.body; inner = { names: new Map(), up: scope }; }
    else {
      const def: Fn = (fn.k === "id" && fns.find((f) => f.name === fn.name)) || fail("`go` can start a function you wrote, or `func() { ... }()`.", call.line);
      ({ params, end, name } = def);
      code = structuredClone(def.body);
      inner = { names: new Map() };
    }
    if (params.length !== call.args.length) fail(`This call passes ${call.args.length} values, but the function takes ${params.length}.`, call.line);
    const id = ++bodies;
    const passed: Site["params"] = [];
    params.forEach(({ name, type }, i) => {
      const arg = call.args[i];
      const plain = arg.k === "un" && arg.op === "&" ? arg.a : arg;
      const kind = kindOf(type);
      if (kind === "value") { resolve(scope, arg, body); passed.push({ sym: declare(inner, name, "value", id, call.line, { used: true }), value: arg }); return; }
      if (plain.k !== "id") return fail(`Pass a variable for \`${name}\`.`, arg.line);
      const sym = find(scope, plain.name, body, arg.line);
      if (sym.kind !== kind) fail(`\`${plain.name}\` can't be used as \`${name} ${type}\`.`, arg.line);
      if (kind === "chan" || kind === "ctx") channelNames.add(name);
      inner.names.set(name, sym);
    });
    walk(inner, code, id);
    return { params: passed, body: code, end, fn: name };
  }

  function resolve(scope: Scope, e: Ex, body: number): void {
    switch (e.k) {
      case "id": if (e.name === "nil") break; (e as Bound<Ex>).sym = find(scope, e.name, body, e.line); break;
      case "path": if (!/^(fmt|time|sync|context)$/.test(e.of) || lookup(scope, e.of)) (e as Bound<Ex>).sym = find(scope, e.of, body, e.line); break;
      case "bin": resolve(scope, e.a, body); resolve(scope, e.b, body); break;
      case "un": resolve(scope, e.a, body); break;
      case "recv": resolve(scope, e.ch, body); break;
      case "make": if (e.cap) resolve(scope, e.cap, body); break;
      case "list": e.items.forEach((i) => resolve(scope, i, body)); break;
      case "call":
        if (e.fn.k === "path" && e.fn.name === "Go") {
          resolve(scope, e.fn, body);
          const f = e.args[0];
          if (f?.k !== "func") return fail("`wg.Go` takes `func() { ... }`.", e.line);
          (e as Bound<Ex>).site = bindSite(scope, { ...e, fn: f, args: [] }, body);
          return;
        }
        if (e.fn.k === "path") resolve(scope, e.fn, body);
        else if (e.fn.k === "id" && e.fn.name !== "close") resolve(scope, e.fn, body);
        else if (e.fn.k === "func") fail("Call `func() { ... }()` with `go` or `defer` here.", e.line);
        e.args.forEach((a) => resolve(scope, a, body));
    }
  }

  function define(scope: Scope, name: string, value: Ex | undefined, type: string, body: number, line: number): Sym | undefined {
    if (name === "_") return undefined;
    if (value?.k === "make") {
      if (!value.type.startsWith("chan ")) fail("Only channels can be made here.", line);
      return declare(scope, name, "chan", body, line, { zero: ZERO[value.type.slice(5)] ?? 0 });
    }
    const kind = value?.k === "zero" ? kindOf(value.type) : value?.k === "list" ? "list" : kindOf(type);
    if (value?.k === "call" && value.fn.k === "path" && value.fn.of === "time" && value.fn.name === "After") return declare(scope, name, "chan", body, line);
    return declare(scope, name, kind, body, line, value?.k === "list" ? { list: value.items, duration: value.type === "time.Duration" } : { zero: kind === "chan" ? 0 : (ZERO[type] ?? 0) });
  }

  const isDuration = (e: Ex) => (e.k === "list" ? e.type === "time.Duration" : !!(e as Bound<Ex>).sym?.duration);

  function walk(outer: Scope, code: St[], body: number) {
    const scope: Scope = { names: new Map(), up: outer };
    for (const s of code) one(scope, s, body);
  }
  function one(scope: Scope, s: St, body: number) {
    const b = s as Bound<St>;
    switch (s.k) {
      case "define": {
        s.values.forEach((v) => resolve(scope, v, body));
        const [v] = s.values;
        if (s.names.length === 2 && v.k === "call" && v.fn.k === "path" && v.fn.of === "context") {
          const done = unique(`${s.names[0]}.Done()`);
          const timeout = v.fn.name === "WithTimeout";
          b.syms = [declare(scope, s.names[0], "ctx", body, s.line, { done, timeout }), s.names[1] === "_" ? undefined : declare(scope, s.names[1], "cancel", body, s.line, { done })];
        } else if (s.names.length === 2 && s.values.length === 1) {
          if (v.k !== "recv") fail("Two names on the left need two values, or a receive such as `v, ok := <-ch`.", s.line);
          b.syms = s.names.map((n) => define(scope, n, undefined, "", body, s.line));
        } else {
          if (s.names.length !== s.values.length) fail(`There are ${s.names.length} names but ${s.values.length} values.`, s.line);
          b.syms = s.names.map((n, i) => define(scope, n, s.values[i], "", body, s.line));
        }
        break;
      }
      case "var": if (s.value) resolve(scope, s.value, body); b.syms = s.names.map((n) => define(scope, n, s.value, s.type, body, s.line)); break;
      case "assign":
        resolve(scope, s.value, body);
        if (s.name === "_") break;
        { const before = lookup(scope, s.name)?.used; b.sym = find(scope, s.name, body, s.line); b.sym.mutated = true; if (!s.op) b.sym.used = before ?? false; }
        break;
      case "send": resolve(scope, s.ch, body); resolve(scope, s.value, body); break;
      case "expr": resolve(scope, s.e, body); break;
      case "go": b.site = bindSite(scope, s.call as Extract<Ex, { k: "call" }>, body); break;
      case "defer": {
        const call = s.call as Extract<Ex, { k: "call" }>;
        if (call.fn.k === "func") { if (call.args.length) fail("A deferred `func` can't take arguments here.", s.line); walk(scope, call.fn.body, body); }
        else resolve(scope, call, body);
        break;
      }
      case "for": {
        const inner: Scope = { names: new Map(), up: scope };
        if (s.range) {
          resolve(scope, s.range.over, body);
          b.syms = s.range.names.map((n) => (n === "_" ? undefined : declare(inner, n, "value", body, s.line, { duration: isDuration(s.range!.over) })));
        }
        if (s.init) one(inner, s.init, body);
        if (s.cond) resolve(inner, s.cond, body);
        if (s.post) { one(inner, s.post, body); (s.post as Bound<St>).sym!.mutated = false; }
        walk(inner, s.body, body);
        break;
      }
      case "if": {
        const inner: Scope = { names: new Map(), up: scope };
        if (s.init) one(inner, s.init, body);
        resolve(inner, s.cond, body);
        walk(inner, s.then, body);
        if (s.else) walk(inner, s.else, body);
        break;
      }
      case "select":
        for (const c of s.cases) {
          const inner: Scope = { names: new Map(), up: scope };
          if (c.comm) one(inner, c.comm, body);
          walk(inner, c.body, body);
        }
    }
  }
  walk({ names: new Map() }, main.body, 0);
  for (const s of all) if (!s.used && s.kind !== "wg" && s.kind !== "mutex") fail(`\`${s.name}\` is declared and not used.`, s.line);

  // Pass 2: write engine statements.
  const at: Record<Label, number> = {};
  const mem: Record<string, Val> = {};
  const seen = new Map<number, number>();
  const mark = (line: number): Label => { const n = seen.get(line) ?? 0; seen.set(line, n + 1); const label = n ? `${line}.${n}` : `${line}`; at[label] = line; return label; };
  const shared = (s: Sym) => s.kind === "value" && s.captured && s.mutated;
  let temps = 0;
  let timers = 0;
  /** Loops and selects around the current statement, innermost last. */
  type Frame = { loop: boolean; label?: string };
  interface Value { get: (env: Env) => Val; constant?: Val }

  const fixed = (v: Val): Value => ({ get: () => v, constant: v });
  function value(e: Ex, pre: Stmt[]): Value {
    const sym = (e as Bound<Ex>).sym;
    switch (e.k) {
      case "lit": return fixed(e.v);
      case "id": {
        if (sym?.kind !== "value") return fail(`\`${e.name}\` can't be used as a value here.`, e.line);
        const key = sym!.key;
        if (shared(sym!)) { const into = `$${temps++}`; pre.push({ do: "read", mem: key, into, at: mark(e.line) }); return { get: (env) => env[into] }; }
        return sym!.constant !== undefined && !sym!.mutated ? fixed(sym!.constant) : { get: (env) => env[key] };
      }
      case "path":
        if (e.of === "time" && e.name in UNITS) return fixed(UNITS[e.name]);
        return fail(`\`${e.of}.${e.name}\` is not supported here.`, e.line);
      case "recv": { const into = `$${temps++}`; pre.push({ do: "recv", ch: channelOf(e.ch, pre), into, at: mark(e.line) }); return { get: (env) => env[into] }; }
      case "un": {
        const a = value(e.a, pre);
        const f = e.op === "-" ? (v: Val) => -Number(v) : e.op === "!" ? (v: Val) => !v : fail("`&` only works on a WaitGroup or Mutex that is passed to a function.", e.line);
        return a.constant !== undefined ? fixed(f(a.constant)) : { get: (env) => f(a.get(env)) };
      }
      case "bin": {
        // `ctx.Err() != nil` looks at the Done channel without waiting.
        const err = e.a.k === "call" && e.a.fn.k === "path" && e.a.fn.name === "Err" ? (e.a.fn as Bound<Ex>).sym : undefined;
        if (err?.kind === "ctx" && e.b.k === "id" && e.b.name === "nil") {
          const into = `$${temps++}`;
          const store = (v: boolean): Stmt[] => [{ do: "let", name: into, value: v === (e.op === "!="), at: mark(e.line), quiet: true }];
          pre.push({ do: "select", text: "ctx.Err()", at: mark(e.line), cases: [{ recv: err.done!, at: mark(e.line), body: store(true) }], default: { at: mark(e.line), body: store(false) } });
          return { get: (env) => env[into] };
        }
        // `time.Duration(n) * time.Millisecond`: the unit makes it a time, so the conversion itself changes nothing.
        const plain = (x: Ex, other: Ex) => (e.op === "*" && other.k === "path" && other.of === "time" && callTo(x, "time", "Duration")) || x;
        const [a, b] = [value(plain(e.a, e.b), pre), value(plain(e.b, e.a), pre)];
        const f = OPS[e.op];
        return a.constant !== undefined && b.constant !== undefined ? fixed(f(a.constant, b.constant)) : { get: (env) => f(a.get(env), b.get(env)) };
      }
      case "call": {
        const f = e.fn as Bound<Ex>;
        if (f.k === "path" && f.sym?.kind === "ctx" && f.name === "Err") return fixed(f.sym.timeout && !all.some((s) => s.kind === "cancel" && s.done === f.sym!.done && s.cancelled) ? "context deadline exceeded" : "context canceled");
        if (callTo(e, "time", "Duration")) return fail("Multiply `time.Duration(…)` by a unit, such as `time.Millisecond`.", e.line);
        return fail(`\`${source.slice(e.fn.from, e.fn.to)}\` is not supported here.`, e.line);
      }
      default: return fail("This value is not supported here.", e.line);
    }
  }
  function channelOf(e: Ex, pre: Stmt[]): string {
    const sym = (e as Bound<Ex>).sym;
    if (e.k === "id" && sym!.kind === "chan") return sym!.key;
    if (e.k === "call" && e.fn.k === "path") {
      const f = e.fn as Bound<typeof e.fn>;
      if (f.sym?.kind === "ctx" && f.name === "Done") return f.sym.done!;
      if (f.of === "time" && f.name === "After") {
        const ch = `timer${timers++ || ""}@`;
        pre.push({ do: "after", ch, ms: asExpr(value(e.args[0], pre)), at: mark(e.line) });
        return ch;
      }
    }
    return fail(`\`${source.slice(e.from, e.to)}\` is not a channel.`, e.line);
  }
  const asExpr = (v: Value): Expr => v.constant ?? v.get;
  /** Reading a channel or shared memory is already a step, so storing the result is not another one. */
  const waits = (pre: Stmt[]) => pre.some((s) => s.do === "recv" || s.do === "read");

  function store(sym: Sym, v: Ex, line: number, out: Stmt[]) {
    const direct = v as Bound<Ex>;
    if (shared(sym)) { const w = value(v, out); out.push({ do: "write", mem: sym.key, value: asExpr(w), at: mark(line) }); return; }
    if (v.k === "recv") { out.push({ do: "recv", ch: channelOf(v.ch, out), into: sym.key, at: mark(line) }); return; }
    if (v.k === "id" && direct.sym && shared(direct.sym)) { out.push({ do: "read", mem: direct.sym.key, into: sym.key, at: mark(line) }); return; }
    const w = value(v, out);
    if (w.constant !== undefined && !sym.mutated && v.k === "lit") sym.constant = w.constant;
    out.push({ do: "let", name: sym.key, value: asExpr(w), at: mark(line), quiet: v.k === "lit" || waits(out) });
  }
  function make(sym: Sym, v: Extract<Ex, { k: "make" }>, line: number, out: Stmt[]) {
    const cap = v.cap ? value(v.cap, out).constant : 0;
    if (typeof cap !== "number") return fail("The buffer size has to be a fixed number here.", line);
    out.push({ do: "make", ch: sym.key, cap, zero: sym.zero, at: mark(line) });
  }
  function initial(sym: Sym | undefined, v: Ex, line: number, out: Stmt[]) {
    if (!sym) { value(v, out); return; }
    if (v.k === "make") return make(sym, v, line, out);
    if (sym.kind === "wg" || sym.kind === "mutex" || sym.kind === "list") return;
    if (sym.kind === "chan" && v.k === "call") { out.push({ do: "after", ch: sym.key, ms: asExpr(value(v.args[0], out)), at: mark(line) }); return; }
    if (shared(sym)) {
      const pre: Stmt[] = [];
      const w = value(v, pre);
      if (w.constant !== undefined) { mem[sym.key] = w.constant; return; }
      mem[sym.key] = 0;
    }
    store(sym, v, line, out);
  }
  function spawn(site: Site, line: number, loops: Frame[], wg?: string): Stmt[] {
    const pre: Stmt[] = [];
    const env = Object.fromEntries(site.params.map(({ sym, value: v }) => [sym.key, asExpr(value(v, pre))]));
    for (const { sym } of site.params) if (shared(sym)) fail(`\`${sym.name}\` can't be shared with a goroutine started inside this function.`, line);
    const base = tags.get(line) ?? comments.get(line) ?? site.fn ?? "g#";
    const many = loops.some((f) => f.loop) || (!!site.fn && sites.get(site.fn)! > 1);
    const name = base.includes("#") || !many ? base : `${base} #`;
    return [...pre, { do: "go", name, body: block(site.body, []), env, wg, at: mark(line), end: mark(site.end) }];
  }
  const sites = new Map<string, number>();
  for (const [i, t] of toks.entries()) if (t.v === "go" && toks[i + 1]?.t === "id") sites.set(toks[i + 1].v, (sites.get(toks[i + 1].v) ?? 0) + 1);
  /** A short comment after `go` names the goroutine: `go func() { // worker` */
  const comments = new Map(toks.filter((t) => t.t === "comment").map((t) => [t.line, t.v.slice(2).trim()] as const).filter(([, v]) => /^[A-Za-z]\w{0,11} ?#?$/.test(v)));

  function call(e: Extract<Ex, { k: "call" }>, frames: Frame[], out: Stmt[]) {
    const fn = e.fn as Bound<Ex>;
    const { line } = e;
    const need = (n: number) => { if (e.args.length !== n) fail(`\`${source.slice(fn.from, fn.to)}\` takes ${n || "no"} argument${n === 1 ? "" : "s"}.`, line); };
    if (fn.k === "id") {
      if (fn.name === "close") { need(1); const ch = channelOf(e.args[0], out); out.push({ do: "close", ch, at: mark(line) }); return; }
      if (fn.sym?.kind === "cancel") { need(0); fn.sym.cancelled = true; out.push({ do: "cancel", ch: fn.sym.done!, at: mark(line) }); return; }
      return fail(`\`${fn.name}\` can't be called here.`, line);
    }
    if (fn.k !== "path") return fail("This call is not supported here.", line);
    const { sym, name } = fn;
    if (sym?.kind === "wg") {
      if (name === "Add") { need(1); const n = value(e.args[0], out).constant; if (typeof n !== "number") return fail("`Add` needs a fixed number here.", line); out.push({ do: "wg.add", wg: sym.key, n, at: mark(line) }); return; }
      if (name === "Done") { need(0); out.push({ do: "wg.done", wg: sym.key, at: mark(line) }); return; }
      if (name === "Wait") { need(0); out.push({ do: "wg.wait", wg: sym.key, at: mark(line) }); return; }
      if (name === "Go") { need(1); out.push(...spawn((e as Bound<Ex>).site!, line, frames, sym.key)); return; }
    }
    if (sym?.kind === "mutex" && (name === "Lock" || name === "Unlock")) { need(0); out.push({ do: name === "Lock" ? "lock" : "unlock", mu: sym.key, at: mark(line) }); return; }
    if (fn.of === "fmt" && name === "Println") {
      if (e.args.some((a) => (a as Bound<Ex>).sym?.duration || (a.k === "path" && a.of === "time"))) fail("Printing a duration is not supported here.", line);
      const parts = e.args.map((a) => value(a, out));
      out.push({ do: "print", value: (env) => parts.map((p) => String(p.get(env))).join(" "), at: mark(line) });
      return;
    }
    if (fn.of === "time" && name === "Sleep") { need(1); out.push({ do: "sleep", ms: asExpr(value(e.args[0], out)), at: mark(line) }); return; }
    fail(`\`${fn.of}.${name}\` is not supported here.`, line);
  }

  function block(code: St[], frames: Frame[]): Stmt[] {
    return code.flatMap((s) => { const out: Stmt[] = []; emit(s, frames, out); return out; });
  }
  function emit(s: St, frames: Frame[], out: Stmt[]) {
    const { sym, syms, site } = s as Bound<St>;
    const { line } = s;
    switch (s.k) {
      case "define": {
        const [v] = s.values;
        if (v.k === "call" && v.fn.k === "path" && v.fn.of === "context") {
          const want = { WithCancel: 1, WithTimeout: 2 }[v.fn.name] ?? fail(`\`context.${v.fn.name}\` is not supported here.`, line);
          if (v.args.length !== want) fail(`\`context.${v.fn.name}\` takes ${want} argument${want > 1 ? "s" : ""}.`, line);
          out.push({ do: "ctx", ch: syms![0]!.done!, ms: want === 2 ? asExpr(value(v.args[1], out)) : undefined, at: mark(line) });
        } else if (s.names.length === 2 && s.values.length === 1 && v.k === "recv") {
          out.push({ do: "recv", ch: channelOf(v.ch, out), into: syms![0]?.key, ok: syms![1]?.key, at: mark(line) });
        } else s.values.forEach((v, i) => initial(syms![i], v, line, out));
        break;
      }
      case "var":
        for (const v of syms!) {
          if (s.value) initial(v, s.value, line, out);
          else if (v?.kind === "chan") out.push({ do: "nil", ch: v.key, at: mark(line) });
          else if (v?.kind === "value") {
            if (shared(v)) mem[v.key] = v.zero ?? 0;
            else out.push({ do: "let", name: v.key, value: v.zero ?? 0, at: mark(line), quiet: true });
          }
        }
        break;
      case "assign": {
        if (!sym) { value(s.value, out); break; }
        if (sym.kind !== "value") fail(`\`${s.name}\` can't be changed after it is made here.`, line);
        const now: Ex = s.op ? { k: "bin", op: s.op, a: { k: "id", name: s.name, sym, line, from: s.from, to: s.to } as Ex, b: s.value, line, from: s.from, to: s.to } : s.value;
        const before = out.length;
        store(sym, now, line, out);
        const last = out.at(-1)!;
        if (last.do === "let" && s.op && s.value.k === "lit") last.quiet = true;
        if (out.length === before) fail("This assignment is not supported here.", line);
        break;
      }
      case "send": { const v = value(s.value, out); out.push({ do: "send", ch: channelOf(s.ch, out), value: asExpr(v), at: mark(line) }); break; }
      case "expr":
        if (s.e.k === "recv") out.push({ do: "recv", ch: channelOf(s.e.ch, out), at: mark(line) });
        else if (s.e.k === "call") call(s.e, frames, out);
        else fail("This line has no effect.", line);
        break;
      case "go": out.push(...spawn(site!, line, frames)); break;
      case "defer": {
        const body: Stmt[] = [];
        const c = s.call as Extract<Ex, { k: "call" }>;
        if (c.fn.k === "func") body.push(...block(c.fn.body, []));
        else {
          const count = all.filter((x) => x.cancelled).length;
          call(c, frames, body);
          // A deferred cancel runs last, so it never decides how the context ended.
          if (all.filter((x) => x.cancelled).length > count) (c.fn as Bound<Ex>).sym!.cancelled = false;
        }
        out.push({ do: "defer", body });
        break;
      }
      case "for": loop(s, frames, out, syms); break;
      case "if": {
        if (s.init) emit(s.init, frames, out);
        const cond = value(s.cond, out);
        out.push({ do: "if", when: (env) => !!cond.get(env), then: block(s.then, frames), else: s.else && block(s.else, frames) });
        break;
      }
      case "select": {
        const cases: SelectCase[] = [];
        let other: { at: Label; body: Stmt[] } | undefined;
        for (const c of s.cases) {
          const inner = [...frames, { loop: false }];
          const m = c.comm;
          if (!m) { other = { at: mark(c.line), body: block(c.body, inner) }; continue; }
          if (m.k === "send") { const v = value(m.value, out); cases.push({ send: channelOf(m.ch, out), value: asExpr(v), at: mark(c.line), body: block(c.body, inner) }); continue; }
          const e = m.k === "expr" ? m.e : m.k === "define" ? m.values[0] : fail("A case has to send or receive.", c.line);
          if (e.k !== "recv") return fail("A case has to send or receive.", c.line);
          const names = (m as Bound<St>).syms ?? [];
          cases.push({ recv: channelOf(e.ch, out), into: names[0]?.key, ok: names[1]?.key, at: mark(c.line), body: block(c.body, inner) });
        }
        out.push({ do: "select", cases, default: other, at: mark(line) });
        break;
      }
      case "return": out.push({ do: "return" }); break;
      case "break": case "continue": {
        const loops = frames.filter((f) => f.loop).reverse();
        if (!loops.length && !frames.length) fail(`\`${s.k}\` has to be inside a loop.`, line);
        if (s.k === "break" && !s.label && !frames.at(-1)!.loop) { out.push({ do: "break", select: true }); break; }
        const outer = s.label ? loops.findIndex((f) => f.label === s.label) : 0;
        if (outer < 0 || !loops.length) fail(s.label ? `No loop around this line is labeled \`${s.label}\`.` : `\`${s.k}\` has to be inside a loop.`, line);
        out.push({ do: s.k, outer });
      }
    }
  }
  function loop(s: Extract<St, { k: "for" }>, frames: Frame[], out: Stmt[], syms: (Sym | undefined)[] = []) {
    const { line } = s;
    const inner = [...frames, { loop: true, label: s.label }];
    if (s.range) {
      const over = s.range.over as Bound<Ex>;
      const list = over.k === "list" ? over.items : over.sym?.kind === "list" ? over.sym.list : undefined;
      if (list) {
        const items = list.map((i) => value(i, []).constant ?? fail("List items have to be fixed values here.", i.line));
        const [index, item] = syms;
        const as = index?.key ?? `$${temps++}`;
        const body = block(s.body, inner);
        if (item) body.unshift({ do: "let", name: item.key, value: (env) => items[Number(env[as])], at: mark(line), quiet: true });
        out.push({ do: "repeat", times: items.length, as, body });
      } else if (over.sym?.kind === "chan" || over.k === "call") {
        out.push({ do: "range", ch: channelOf(over, out), into: syms[0]?.key, at: mark(line), body: block(s.body, inner) });
      } else out.push({ do: "repeat", times: asExpr(value(over, out)), as: syms[0]?.key, body: block(s.body, inner) });
      return;
    }
    if (s.init) {
      const { init, cond, post } = s as { init: Bound<St>; cond?: Ex; post: Bound<St> };
      const i = init.k === "define" ? init.syms?.[0] : undefined;
      if (!i || init.k !== "define" || init.values[0].k !== "lit" || post.k !== "assign" || post.sym !== i || !/^[+-]$/.test(post.op) || post.value.k !== "lit")
        return fail("Only loops that count up or down, like `for i := 0; i < n; i++`, are supported here. `for i := range n` works too.", line);
      if (i.mutated) fail(`\`${i.name}\` can't be changed inside this loop.`, line);
      // The variable is worked out from the number of rounds, so `continue` can't skip the counting.
      const from = Number(init.values[0].v);
      const by = Number(post.value.v) * (post.op === "-" ? -1 : 1);
      const as = `$${temps++}`;
      const counts = by === 1 && cond?.k === "bin" && /^<=?$/.test(cond.op) && (cond.a as Bound<Ex>).sym === i ? cond : undefined;
      const n = counts && value(counts.b, out);
      const body: Stmt[] = [{ do: "let", name: i.key, value: (env) => from + Number(env[as]) * by, at: mark(line), quiet: true }];
      if (cond && !n) { const c = value(cond, body); body.push({ do: "if", when: (env) => !c.get(env), then: [{ do: "break" }] }); }
      body.push(...block(s.body, inner));
      out.push({ do: "repeat", times: n ? (env) => Number(n.get(env)) - from + (counts!.op === "<=" ? 1 : 0) : Infinity, as, body });
      return;
    }
    const body: Stmt[] = [];
    if (s.cond) { const c = value(s.cond, body); body.push({ do: "if", when: (env) => !c.get(env), then: [{ do: "break" }] }); }
    out.push({ do: "forever", body: [...body, ...block(s.body, inner)] });
  }

  const start = mark(main.line);
  const body = block(main.body, []);
  const end = mark(main.end);
  return { source, at, main: body, start, end, mem, channelNames: [...channelNames] };
}

const OPS: Record<string, (a: Val, b: Val) => Val> = {
  "+": (a, b) => (typeof a === "string" ? a + String(b) : Number(a) + Number(b)),
  "-": (a, b) => Number(a) - Number(b),
  "*": (a, b) => Number(a) * Number(b),
  "/": (a, b) => Math.trunc(Number(a) / Number(b)),
  "%": (a, b) => Number(a) % Number(b),
  "==": (a, b) => a === b, "!=": (a, b) => a !== b,
  "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b,
  "&&": (a, b) => !!a && !!b, "||": (a, b) => !!a || !!b,
};

