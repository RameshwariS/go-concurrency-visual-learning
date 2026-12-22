import { GoError, parseGo, type Ex, type Fix, type Fn, type Param, type St } from "./go-syntax";
import { called, canReceiveFrom, canSendOn, elem, fits, format, isBool, isChan, isInt, isKnown, isNumber, isText, settled, shared as common, shown, type Type } from "./go-types";
import { instead, KNOWN, nearest } from "./hints";
import type { Env, Expr, Label, Program, SelectCase, Stmt, Val } from "./types";
import { Unfit } from "./unfit";

export { GoError, type Fix } from "./go-syntax";

type Kind = "value" | "chan" | "wg" | "mutex" | "ctx" | "cancel" | "list" | "func";

/** One declared thing. `body` is the goroutine body it belongs to. */
interface Sym {
  kind: Kind;
  name: string;
  type: Type;
  /** Name inside the engine. It differs from `name` when two declarations share a name. */
  key: string;
  body: number;
  line: number;
  captured: boolean;
  mutated: boolean;
  /** Declared inside a loop, so every round makes a new one. */
  round: boolean;
  /** A `const`. */
  fixed?: boolean;
  constant?: Val;
  zero?: Val;
  list?: Ex[];
  /** The buffer size of a channel, once it is made. */
  cap?: number;
  /** For a context and its cancel function: the Done channel. */
  done?: string;
  /** For `work := func() { ... }` */
  fn?: Extract<Ex, { k: "func" }>;
  scope?: Scope;
}
/** A name for a thing. A parameter can be another name for the caller's channel, with a type of its own. */
interface Bind { name: string; sym: Sym; type: Type; line: number; used: boolean }
type Scope = { names: Map<string, Bind>; up?: Scope };
/** Syntax nodes get their symbols and types attached by the first pass. */
type Bound<T> = T & { sym?: Sym; syms?: (Sym | undefined)[]; site?: Site; type?: Type; /** The names on the left that were there before. */ again?: boolean[]; /** For `defer`: it is certain to be reached. */ sure?: boolean; value?: Value };
/** One place where a function is called or started. It has its own copy of the code. */
interface Site { params: { sym?: Sym; value: Ex }[]; body: St[]; end: number; fn?: string; ret: Type; /** The channel it returns. */ gives?: Sym }
interface Value { get: (env: Env) => Val; constant?: Val }

export interface GoProgram extends Program {
  /** Names in the source that refer to channels, for coloring. */
  channelNames: string[];
}

/** How Go prints an error that is not there. */
const NIL = "<nil>";
const ZERO: Record<string, Val> = { string: "", bool: false, "struct{}": "{}", error: NIL };
const zeroOf = (t: Type): Val => ZERO[t] ?? 0;
const isCall = (e: Ex, of: string, name: string): boolean => e.k === "call" && e.fn.k === "path" && e.fn.of === of && e.fn.name === name;
/** Go counts time in nanoseconds, and the simulator in milliseconds. */
const NANO = 1e-6;
const nanos = (ms: number) => Math.round(ms / NANO) * NANO;
const UNITS: Record<string, number> = { Nanosecond: 1e-6, Microsecond: 1e-3, Millisecond: 1, Second: 1000, Minute: 60_000, Hour: 3_600_000 };
const PACKAGES = /^(fmt|time|sync|context)$/;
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
  const { fns, globals, toks } = parseGo(source);
  const main = fns.find((f) => f.name === "main");
  if (!main) throw new GoError("There is no `func main()`. Every Go program starts there.", 1);
  const fail = (message: string, line: number, fix?: Fix): never => { throw new GoError(message, line, fix); };
  const text = (e: { from: number; to: number }) => source.slice(e.from, e.to);
  const swap = (label: string, e: { from: number; to: number }, to: string): Fix => ({ label, edits: [{ from: e.from, to: e.to, text: to }] });

  // Pass 1: find out what every name means and which type everything has, and which variables goroutines share.
  const taken = new Set<string>();
  const channelNames = new Set<string>();
  const all: Sym[] = [];
  const binds: Bind[] = [];
  /** `nums := gen()`: the channel made in `gen` also goes by this name. */
  const aliases: { sym: Sym; name: string }[] = [];
  const top: Scope = { names: new Map() };
  let bodies = 0;
  let rounds = 0;
  /** The functions being read right now, innermost last. */
  const inside: { of: object; name: string; ret: Type; gives?: Sym }[] = [];
  const visited = new Set<object>();
  const unique = (name: string) => { let key = name; for (let n = 2; taken.has(key); n++) key = `${name} ${n}`; taken.add(key); return key; };
  const bind = (scope: Scope, name: string, sym: Sym, type: Type, line: number, used = false): Bind => {
    const b: Bind = { name, sym, type, line, used };
    scope.names.set(name, b);
    binds.push(b);
    if (sym.kind === "chan" || sym.kind === "ctx") channelNames.add(name);
    return b;
  };
  const declare = (scope: Scope, name: string, kind: Kind, type: Type, body: number, line: number, more: Partial<Sym> = {}, used = false): Sym => {
    const sym: Sym = { kind, name, type, key: unique(name), body, line, captured: false, mutated: false, round: rounds > 0, ...more };
    all.push(sym);
    bind(scope, name, sym, type, line, used);
    return sym;
  };
  const lookup = (scope: Scope | undefined, name: string): Bind | undefined => { for (; scope; scope = scope.up) { const b = scope.names.get(name); if (b) return b; } };
  const names = (scope: Scope | undefined): string[] => (scope ? [...scope.names.keys(), ...names(scope.up)] : []);
  const find = (scope: Scope, name: string, body: number, at: { line: number; from: number; to: number }): Bind => {
    const b = lookup(scope, name);
    if (!b) {
      if (fns.some((f) => f.name === name)) fail(`\`${name}\` is a function. Call it with \`${name}(...)\`, or start it with \`go ${name}(...)\`.`, at.line);
      const other = instead(name);
      if (other) fail(other, at.line);
      const near = nearest(name, [...names(scope), ...fns.map((f) => f.name)]);
      return fail(near ? `\`${name}\` is not declared. Did you mean \`${near}\`?` : `\`${name}\` is not declared.`, at.line, near ? swap(`Change it to ${near}`, { from: at.from, to: at.from + name.length }, near) : undefined);
    }
    b.used = true;
    if (b.sym.body !== body) b.sym.captured = true;
    return b;
  };
  const kindOf = (type: Type): Kind => (isChan(type) ? "chan" : /^\*?sync\.WaitGroup$/.test(type) ? "wg" : /^\*?sync\.Mutex$/.test(type) ? "mutex" : type === "context.Context" ? "ctx" : type === "context.CancelFunc" ? "cancel" : type === "func" ? "func" : type.startsWith("[]") ? "list" : "value");
  /** A type somebody wrote down. */
  const known = (type: Type, line: number): Type => {
    if (isKnown(type)) return type;
    const bare = type.replace(/^(\[\]|\*|<-chan |chan<- |chan )+/, "");
    if (/^\*/.test(type) && isKnown(bare)) return fail("Apart from `*sync.WaitGroup` and `*sync.Mutex`, pointers aren’t in the sandbox.", line);
    const near = nearest(bare, ["int", "string", "bool", "float64", "error", "sync.WaitGroup", "sync.Mutex", "time.Duration", "context.Context", "context.CancelFunc"]);
    return fail(instead(bare) ?? `The sandbox doesn’t know the type \`${bare}\`.${near ? ` Did you mean \`${near}\`?` : ""}`, line);
  };
  /** What a value is, for a message: `"a"` is a `string`. */
  const describe = (e: Ex, t: Type) => (t === "untyped nil" ? "`nil` can’t be used there" : t === "" ? `\`${text(e)}\` doesn’t give a value` : `\`${text(e)}\` is ${called(t)}`);
  const want = (e: Ex, from: Type, to: Type, start: string, line = e.line) => { if (!fits(from, to, e.k === "lit" ? e.v : undefined)) fail(`${start}, but ${describe(e, from)}.`, line); };

  /** `return`, or something that never gets past itself, at the end of every path. */
  const leaves = (code: St[]): boolean => {
    const s = code.at(-1);
    if (!s) return false;
    const breaks = (all: St[]): boolean => all.some((x) => x.k === "break" || (x.k === "if" && (breaks(x.then) || breaks(x.else ?? []))));
    switch (s.k) {
      case "return": return true;
      case "for": return !s.cond && !s.range && !breaks(s.body);
      case "if": return !!s.else && leaves(s.then) && leaves(s.else);
      case "select": return s.cases.every((c) => leaves(c.body) && !breaks(c.body));
      case "switch": return s.arms.some((a) => !a.values) && s.arms.every((a) => leaves(a.body) && !breaks(a.body));
    }
    return false;
  };

  /** Reads the code of a function in its own scope, and checks what it returns. */
  function enter(of: object, name: string, inner: Scope, code: St[], ret: Type, end: number, body: number): Sym | undefined {
    const frame: (typeof inside)[number] = { of, name, ret };
    visited.add(of);
    inside.push(frame);
    walk(inner, code, body);
    inside.pop();
    if (ret && !leaves(code)) fail(`\`${name}\` says it returns ${called(ret)}, so it can’t end without a \`return\`.`, end);
    return frame.gives;
  }

  function bindSite(scope: Scope, call: Extract<Ex, { k: "call" }>, body: number, how: "go" | "call"): Site {
    const fn = call.fn;
    let params: Param[];
    let code: St[];
    let end: number;
    let name: string | undefined;
    let ret: Type;
    let inner: Scope = { names: new Map(), up: top };
    let of: object;
    if (fn.k === "func") { ({ params, end, ret } = fn); of = fn; code = fn.body; inner = { names: new Map(), up: scope }; }
    else if (fn.k === "path" && PACKAGES.test(fn.of) && !lookup(scope, fn.of)) {
      // `go fmt.Println(x)`: the values are worked out first, and printing them is all the goroutine does.
      check(fn);
      if (fn.of !== "fmt" || !fn.name.startsWith("Print")) return fail(`Put this in a function of its own: \`go func() { ${text(call)} }()\`.`, call.line);
      const at = (e: Ex) => ({ line: call.line, from: e.from, to: e.to });
      of = call;
      name = "print";
      ret = "";
      end = call.line;
      const fixed = (a: Ex) => a.k === "lit";
      params = call.args.map((a, i) => ({ name: `value ${i}`, type: "", from: a.from, to: a.to }));
      code = [{ k: "expr", e: { ...call, args: call.args.map((a, i) => (fixed(a) ? a : { k: "id", name: `value ${i}`, ...at(a) })) }, ...at(call) } as St];
    }
    else {
      const b = fn.k === "id" ? lookup(scope, fn.name) : undefined;
      if (b?.sym.kind === "func" && b.sym.fn) {
        find(scope, b.name, body, fn);
        ({ params, end, ret } = b.sym.fn);
        of = b.sym.fn;
        code = structuredClone(b.sym.fn.body);
        inner.up = b.sym.scope;
        name = b.name;
      } else {
        const def: Fn | undefined = fn.k === "id" ? fns.find((f) => f.name === fn.name) : undefined;
        if (!def) { if (fn.k === "id") find(scope, fn.name, body, fn); return fail("`go` can start a function you wrote, or `func() { ... }()`.", call.line); }
        ({ params, end, name, ret } = def);
        of = def;
        code = structuredClone(def.body);
      }
    }
    if (inside.some((f) => f.of === of)) fail(`\`${name ?? "This function"}\` ${how === "go" ? "starts" : "calls"} itself. The sandbox can’t follow that.`, call.line);
    const title = name ?? "this function";
    const rest = params.at(-1)?.rest;
    const least = params.length - (rest ? 1 : 0);
    if (call.args.length < least || (!rest && call.args.length > least)) {
      const n = call.args.length;
      fail(`\`${title}\` takes ${rest ? `at least ${least}` : least || "no"} value${least === 1 ? "" : "s"}${params.length ? ` (${params.map((p) => p.name).join(", ")})` : ""}, but this call passes ${n || "none"}.`.replace("`this function`", "This function"), call.line);
    }
    const id = how === "go" ? ++bodies : body;
    const passed: Site["params"] = [];
    params.forEach(({ name, type, rest, ...at }, i) => {
      if (rest) {
        const items = call.args.slice(i);
        items.forEach((a) => want(a, resolve(scope, a, body), type.slice(2), `\`${name}\` takes ${called(type.slice(2))} each time`));
        declare(inner, name, "list", known(type, call.line), id, call.line, { list: items }, true);
        return;
      }
      const arg = call.args[i];
      if (type) known(type, call.line);
      const kind = kindOf(type);
      if (kind === "func") return fail("Handing a function to another function isn’t supported here.", arg.line);
      if (kind === "wg" || kind === "mutex") {
        const plain = arg.k === "un" && arg.op === "&" ? arg.a : arg;
        if (plain.k !== "id") return fail(`Pass a variable for \`${name}\`.`, arg.line);
        const b = find(scope, plain.name, body, plain);
        if (b.sym.kind !== kind) return fail(`\`${title}\` takes ${called(type)} for \`${name}\`, but ${describe(plain, b.type)}.`, arg.line);
        const given = arg === plain ? b.type : `*${b.type}`;
        if (!type.startsWith("*")) {
          // Go lets this through, and it's one of the best-known mistakes. `go vet` reports it.
          return fail(`\`${title}\` would get a copy of \`${plain.name}\`${kind === "wg" ? ", so nobody hears when that copy is done" : ", and locking the copy keeps nobody out"}. Pass a pointer to the real one: \`${name} *${type}\` here, and \`&${plain.name}\` in the call.`, arg.line,
            { label: "Pass a pointer", edits: [{ from: at.from, to: at.from, text: "*" }, ...(b.type.startsWith("*") || arg !== plain ? [] : [{ from: arg.from, to: arg.from, text: "&" }])] });
        }
        if (given !== type) return fail(`\`${title}\` wants a pointer to \`${plain.name}\`, so write \`&${plain.name}\`.`, arg.line, swap(`Change it to &${plain.name}`, arg, `&${plain.name}`));
        bind(inner, name, b.sym, type, call.line, true);
        return;
      }
      const got = resolve(scope, arg, body);
      if (type) want(arg, got, type, `\`${title}\` takes ${called(type)} for \`${name}\``);
      if (kind === "value") { passed.push({ sym: declare(inner, name, "value", type || settled(got), id, call.line, {}, true), value: arg }); return; }
      const a = arg as Bound<Ex>;
      const sym = a.sym ?? a.site?.gives;
      if (!sym || (arg.k !== "id" && arg.k !== "call")) return fail(`Pass a variable for \`${name}\`.`, arg.line);
      if (sym.body !== id) sym.captured = true;
      if (a.site) passed.push({ value: arg });
      bind(inner, name, sym, type, call.line, true);
    });
    const gives = enter(of, name ?? "This function", inner, code, ret, end, id);
    return { params: passed, body: code, end, fn: name, ret, gives };
  }

  /** Refuses names that a package doesn't have, or that the simulator doesn't know. */
  function check(e: Extract<Ex, { k: "path" }>) {
    if (KNOWN[e.of]?.includes(e.name)) return;
    const near = nearest(e.name, KNOWN[e.of] ?? []);
    const other = instead(`${e.of}.${e.name}`);
    fail(other ?? (near ? `There is no \`${e.of}.${e.name}\`. Did you mean \`${e.of}.${near}\`?` : `\`${e.of}.${e.name}\` is not supported here.`), e.line, near && !other ? swap(`Change it to ${e.of}.${near}`, e, `${e.of}.${near}`) : undefined);
  }

  /** Looks up every name in an expression, and returns its type. */
  function resolve(scope: Scope, e: Ex, body: number): Type { return ((e as Bound<Ex>).type = typeOf(scope, e, body)); }
  function typeOf(scope: Scope, e: Ex, body: number): Type {
    const node = e as Bound<Ex>;
    const number = (x: Ex, what: string) => { const t = resolve(scope, x, body); if (!isInt(t) && t !== "?") fail(`${what} has to be a whole number, but ${describe(x, t)}.`, x.line); };
    const time = (x: Ex, what: string) => {
      const t = resolve(scope, x, body);
      if (isInt(t) && t !== "untyped int" && t !== "time.Duration") fail(`${what} needs a length of time, but ${describe(x, t)}. Write \`time.Duration(${text(x)}) * time.Millisecond\`.`, x.line, swap("Turn it into a time", x, `time.Duration(${text(x)}) * time.Millisecond`));
      want(x, t, "time.Duration", `${what} needs a length of time, such as \`50 * time.Millisecond\``);
    };
    switch (e.k) {
      case "lit": return e.type ?? (typeof e.v === "string" ? "untyped string" : typeof e.v === "boolean" ? "untyped bool" : Number.isInteger(e.v) ? "untyped int" : "untyped float");
      case "id": { if (e.name === "nil") return "untyped nil"; const b = find(scope, e.name, body, e); node.sym = b.sym; return b.type; }
      case "path": {
        const b = lookup(scope, e.of);
        if (b) { node.sym = find(scope, e.of, body, e).sym; return "?"; }
        if (!PACKAGES.test(e.of)) {
          const other = instead(`${e.of}.${e.name}`);
          const near = other ? undefined : nearest(e.of, [...Object.keys(KNOWN), ...names(scope)]);
          return fail(other ?? `\`${e.of}\` is not declared.${near ? ` Did you mean \`${near}\`?` : ""}`, e.line, near ? swap(`Change it to ${near}`, { from: e.from, to: e.from + e.of.length }, near) : undefined);
        }
        check(e);
        return e.of === "time" && e.name in UNITS ? "time.Duration" : "?";
      }
      case "bin": {
        const [a, b] = [resolve(scope, e.a, body), resolve(scope, e.b, body)];
        if (e.op === "&&" || e.op === "||") { for (const [x, t] of [[e.a, a], [e.b, b]] as const) if (!isBool(t)) fail(`\`${e.op}\` needs true or false on both sides, but ${describe(x, t)}.`, x.line); return a === "untyped bool" ? b : a; }
        const t = common(a, b, e.a.k === "lit" ? e.a.v : undefined, e.b.k === "lit" ? e.b.v : undefined);
        const compares = /^([=!]=|[<>]=?)$/.test(e.op);
        if (e.op === "<" && isChan(a)) fail(`To send on \`${text(e.a)}\`, write \`${text(e.a)} <- ${text(e.b)}\`.`, e.line, swap("Turn it into a send", e, `${text(e.a)} <- ${text(e.b)}`));
        if (!t) {
          const n = a === "time.Duration" ? e.b : b === "time.Duration" ? e.a : undefined;
          const other = n === e.a ? a : b;
          if (n && isNumber(other)) return fail(`Go doesn’t mix ${called(other)} with a length of time. Turn \`${text(n)}\` into a time first: \`time.Duration(${text(n)})\`.`, e.line, swap("Turn it into a time", n, `time.Duration(${text(n)})`));
          return fail(`Go can’t ${compares ? "compare" : `use \`${e.op}\` on`} these two: ${describe(e.a, a)} and ${describe(e.b, b)}.`, e.line);
        }
        if (compares) { if (/[<>]/.test(e.op) && !isNumber(t) && !isText(t) && t !== "?") fail(`\`${e.op}\` only works on numbers and text.`, e.line); return "untyped bool"; }
        if (t !== "?" && !(isNumber(t) || (e.op === "+" && isText(t)))) fail(`\`${e.op}\` doesn’t work here, because ${describe(e.a, a)}.`, e.line);
        if (e.op === "%" && !isInt(t) && t !== "?") fail("`%` only works on whole numbers.", e.line);
        return t;
      }
      case "un": {
        if (e.op === "&") return e.a.k === "zero" ? `*${e.a.type}` : (resolve(scope, e.a, body), fail("`&` only works on a WaitGroup or a Mutex that you pass to a function.", e.line));
        const t = resolve(scope, e.a, body);
        if (e.op === "!" ? !isBool(t) : !isNumber(t) && t !== "?") fail(`\`${e.op}\` doesn’t work here, because ${describe(e.a, t)}.`, e.line);
        return t;
      }
      case "recv": {
        const t = resolve(scope, e.ch, body);
        if (!isChan(t)) return fail(`You can only receive from a channel, but ${describe(e.ch, t)}.`, e.line);
        if (!canReceiveFrom(t)) return fail(`\`${text(e.ch)}\` is a \`${t}\` here, so this function may only send on it.`, e.line);
        return elem(t);
      }
      case "make": known(e.type, e.line); if (!isChan(e.type)) fail("Only channels can be made here.", e.line); if (e.cap) number(e.cap, "The size of a buffer"); return e.type;
      case "zero": return e.type;
      case "func": return "func";
      case "list": known(e.type, e.line); e.items.forEach((i) => want(i, resolve(scope, i, body), e.type, `This list holds \`${e.type}\` values`)); return `[]${e.type}`;
      case "index": { const t = resolve(scope, e.list, body); if (!t.startsWith("[]")) fail(`Only lists have numbered items, but ${describe(e.list, t)}.`, e.line); number(e.i, "The position in a list"); return t.slice(2); }
      case "call": return typeOfCall(scope, e, body, time);
    }
  }
  function typeOfCall(scope: Scope, e: Extract<Ex, { k: "call" }>, body: number, time: (x: Ex, what: string) => void): Type {
    const node = e as Bound<Ex>;
    const { fn } = e;
    const need = (n: number, name = text(fn)) => { if (e.args.length !== n) fail(`\`${name}\` takes ${n || "no"} value${n === 1 ? "" : "s"}, but this call passes ${e.args.length || "none"}.`, e.line); };
    const channel = (x: Ex, what: string) => { const t = resolve(scope, x, body); if (!isChan(t)) fail(`${what} works on a channel, but ${describe(x, t)}.`, x.line); return t; };
    if (fn.k === "path") {
      resolve(scope, fn, body);
      const { sym } = fn as Bound<Ex>;
      const methods: Partial<Record<Kind, string[]>> = { wg: ["Add", "Done", "Wait", "Go"], mutex: ["Lock", "Unlock"], ctx: ["Done", "Err"] };
      if (sym) {
        const has = methods[sym.kind] ?? [];
        if (!has.includes(fn.name)) {
          const near = nearest(fn.name, has);
          fail(near ? `\`${fn.of}\` has no \`${fn.name}\`. Did you mean \`${near}\`?` : has.length ? `The sandbox doesn’t know \`${text(fn)}\`. With \`${fn.of}\` you can use ${has.map((h) => `\`${h}\``).join(", ")}.` : `\`${text(fn)}\` is not supported here.`, e.line, near ? swap(`Change it to ${near}`, { from: fn.to - fn.name.length, to: fn.to }, near) : undefined);
        }
        if (fn.name === "Go") {
          need(1);
          const f = e.args[0];
          if (f.k !== "func") return fail("`wg.Go` takes `func() { ... }`.", e.line);
          if (f.params.length || f.ret) return fail("The function in `wg.Go` can’t take or return values.", e.line);
          node.site = bindSite(scope, { ...e, fn: f, args: [] }, body, "go");
          return "";
        }
        need(fn.name === "Add" ? 1 : 0);
        if (fn.name === "Add") want(e.args[0], resolve(scope, e.args[0], body), "int", "`Add` takes a whole number");
        return fn.name === "Err" ? "error" : fn.name === "Done" && sym.kind === "ctx" ? "<-chan struct{}" : "";
      }
      switch (`${fn.of}.${fn.name}`) {
        case "time.Sleep": need(1); time(e.args[0], "`time.Sleep`"); return "";
        case "time.After": need(1); time(e.args[0], "`time.After`"); return "<-chan time.Time";
        case "time.Duration": { need(1); const t = resolve(scope, e.args[0], body); if (!isNumber(t) && t !== "?") fail(`\`time.Duration\` takes a number, but ${describe(e.args[0], t)}.`, e.line); return "time.Duration"; }
        case "context.WithCancel": need(1); parent(scope, e.args[0], body); return "context";
        case "context.WithTimeout": need(2); parent(scope, e.args[0], body); time(e.args[1], "`context.WithTimeout`"); return "context";
        case "context.Background": case "context.TODO": return fail(`Use \`${text(fn)}()\` inside \`context.WithCancel(...)\` or \`context.WithTimeout(...)\`.`, e.line);
      }
      if (fn.of !== "fmt") return fail(`\`${text(fn)}\` can’t be called here.`, e.line);
      const types = e.args.map((a) => {
        const t = resolve(scope, a, body);
        if (t === "") fail(`${describe(a, t)}, so there is nothing to print.`, a.line);
        if (t === "time.Time") fail("This is the time of day, which is different in every run. The sandbox can’t print it.", a.line);
        if (isChan(t) || /^(\*?sync\.|context|func)/.test(t) || t.startsWith("[]")) fail(`The sandbox can’t print ${called(t)}.${isChan(t) ? ` To print a value from it, receive one first: \`<-${text(a)}\`.` : ""}`, a.line, isChan(t) && a.k === "id" ? swap(`Change it to <-${text(a)}`, a, `<-${text(a)}`) : undefined);
        return t;
      });
      const [first] = e.args;
      if (fn.name === "Println" || fn.name === "Sprint") {
        const last = e.args.at(-1);
        if (fn.name === "Println" && last?.k === "lit" && String(last.v).endsWith("\n")) fail("`Println` ends the line by itself. Leave out the `\\n`.", last.line, text(last).endsWith('\\n"') ? swap("Remove the \\n", { from: last.to - 3, to: last.to - 1 }, "") : undefined);
        if (e.args.some((a) => a.k === "lit" && String(a.v).trimEnd().includes("\n"))) fail("The sandbox prints one line at a time. Use one `Println` for each line.", e.line);
        if (fn.name === "Println" && first?.k === "lit" && /%[dsvqt]/.test(String(first.v))) fail("`Println` doesn’t fill in placeholders such as `%d`. That is what `fmt.Printf` does.", first.line);
        return fn.name === "Sprint" ? "string" : "";
      }
      if (first?.k !== "lit" || typeof first.v !== "string") return fail(`\`${text(fn)}\` starts with a text in quotes, such as \`"got %d\\n"\`.`, e.line);
      if (fn.name === "Printf" && !first.v.endsWith("\n")) fail("End this text with `\\n`, so that it prints a whole line.", first.line, text(first).endsWith('"') ? swap("Add \\n", { from: first.to - 1, to: first.to - 1 }, "\\n") : undefined);
      if (first.v.slice(0, -1).includes("\n")) fail("The sandbox prints one line at a time. Use one `Printf` for each line.", first.line);
      const { parts, unknown } = format(first.v);
      if (unknown !== undefined) fail(`The sandbox doesn’t know the placeholder \`${unknown}\`. It knows \`%d\`, \`%s\`, \`%v\`, \`%q\`, \`%t\` and \`%f\`.`, first.line);
      const slots = parts.filter((x) => typeof x !== "string");
      if (slots.length !== e.args.length - 1) fail(`This text has ${slots.length || "no"} placeholder${slots.length === 1 ? "" : "s"}, but ${e.args.length - 1 || "no"} value${e.args.length === 2 ? "" : "s"} to put in.`, e.line);
      slots.forEach((s, i) => { if (types[i + 1] !== "?" && !s.takes(types[i + 1])) fail(`\`${s.verb}\` is for ${s.wants}, but ${describe(e.args[i + 1], types[i + 1])}. \`%v\` works for everything.`, e.line); });
      return fn.name === "Sprintf" ? "string" : "";
    }
    if (fn.k === "func") { node.site = bindSite(scope, e, body, "call"); return node.site.ret; }
    if (fn.k !== "id") return fail("This call is not supported here.", e.line);
    const b = lookup(scope, fn.name);
    if (!b && !fns.some((f) => f.name === fn.name)) {
      if (fn.name === "close") {
        need(1);
        const t = channel(e.args[0], "`close`");
        if (!canSendOn(t)) fail(`\`${text(e.args[0])}\` is a \`${t}\` here, so this function may only receive. Let the sender close it.`, e.line);
        return "";
      }
      if (fn.name === "len" || fn.name === "cap") {
        need(1);
        const t = resolve(scope, e.args[0], body);
        if (!isChan(t) && !(fn.name === "len" && t.startsWith("[]"))) fail(`\`${fn.name}\` works on ${fn.name === "len" ? "lists and channels" : "channels"} here, but ${describe(e.args[0], t)}.`, e.line);
        return "int";
      }
      if (isKnown(fn.name) && isNumber(fn.name)) {
        need(1);
        const t = resolve(scope, e.args[0], body);
        if (!isNumber(t) && t !== "?") fail(`\`${fn.name}(…)\` turns one kind of number into another, but ${describe(e.args[0], t)}.`, e.line);
        return fn.name;
      }
      if (fn.name === "string") fail("To turn a number into text, use `fmt.Sprint(…)`.", e.line);
      const near = nearest(fn.name, ["close", "len", "cap", "make", ...names(scope), ...fns.map((f) => f.name)]);
      if (near && !instead(fn.name)) fail(`There is no function called \`${fn.name}\`. Did you mean \`${near}\`?`, e.line, swap(`Change it to ${near}`, fn, near));
      return fail(instead(fn.name) ?? `There is no function called \`${fn.name}\`.`, e.line);
    }
    if (b?.sym.kind === "cancel") { need(0); (fn as Bound<Ex>).sym = find(scope, fn.name, body, fn).sym; return ""; }
    if (b && b.sym.kind !== "func") return fail(`\`${fn.name}\` is not a function. It is ${called(b.type)}.`, e.line);
    node.site = bindSite(scope, e, body, "call");
    return node.site.ret;
  }
  /** The context a new one is made from. */
  function parent(scope: Scope, e: Ex, body: number) {
    if (isCall(e, "context", "Background") || isCall(e, "context", "TODO")) return;
    const t = resolve(scope, e, body);
    if (t === "context.Context") fail("A context made from another context isn’t supported here. Start from `context.Background()`.", e.line);
    fail("This has to start from `context.Background()`.", e.line);
  }

  /** Makes a new name from `name := value` or `var name type = value`. */
  function define(scope: Scope, name: string, value: Ex | undefined, type: Type, body: number, line: number): Sym | undefined {
    const v = value as Bound<Ex> | undefined;
    const got = v?.type ?? type;
    if (v) {
      if (got === "") fail(`${describe(v, "")}, so there is nothing to put in \`${name}\`.`, line);
      if (got === "context") fail("This gives two things: `ctx, cancel := …`.", line);
      if (got === "untyped nil" && !type) fail(`Go can’t tell what type \`${name}\` should have. Write \`var ${name} chan int\`, for example.`, line);
      if (type) want(v, got, type, `\`${name}\` holds ${called(type)}`, line);
    }
    if (name === "_") return undefined;
    const t = type || settled(got);
    const kind = kindOf(t);
    if (kind === "chan" && v && (v.k === "id" || v.site)) {
      const sym = v.k === "id" ? v.sym : v.site!.gives;
      if (!sym) return v.type === "untyped nil" ? declare(scope, name, kind, t, body, line, { zero: zeroOf(elem(t)) }) : fail("This channel can’t be followed here. Make it in this function.", line);
      if (v.site) aliases.push({ sym, name });
      bind(scope, name, sym, t, line);
      return undefined;
    }
    if (kind === "func") {
      if (v?.k !== "func") return fail(`Write the function out here: \`${name} := func() { ... }\`.`, line);
      return declare(scope, name, kind, "func", body, line, { fn: v, scope });
    }
    if (kind === "list") return v?.k === "list" ? declare(scope, name, kind, t, body, line, { list: v.items }) : v?.k === "id" ? (bind(scope, name, v.sym!, t, line), undefined) : fail("An empty list isn’t much use here, because lists can’t grow in the sandbox. Write its values out: `[]int{1, 2, 3}`.", line);
    if ((kind === "ctx" || kind === "wg" || kind === "mutex") && v?.k === "id") { bind(scope, name, v.sym!, t, line); return undefined; }
    if (kind === "ctx" || kind === "cancel") return fail("Make a context with `ctx, cancel := context.WithCancel(context.Background())`.", line);
    return declare(scope, name, kind, t, body, line, { zero: zeroOf(kind === "chan" ? elem(t) : t) });
  }

  function walk(outer: Scope, code: St[], body: number) {
    const scope: Scope = { names: new Map(), up: outer };
    for (const s of code) one(scope, s, body);
  }
  const condition = (scope: Scope, e: Ex, body: number, word: string) => {
    const t = resolve(scope, e, body);
    if (!isBool(t)) fail(`\`${word}\` needs something that is true or false, but ${describe(e, t)}.`, e.line);
  };
  function one(scope: Scope, s: St, body: number) {
    const b = s as Bound<St>;
    switch (s.k) {
      case "define": {
        const [v] = s.values;
        const types = s.values.map((x) => (x.k === "func" && s.names.length === s.values.length ? ((x as Bound<Ex>).type = "func") : resolve(scope, x, body)));
        const old = s.names.map((n) => (n === "_" ? undefined : scope.names.get(n)));
        if (s.names.every((n, i) => n === "_" || old[i])) fail(s.names.length === 1 && s.names[0] !== "_" ? `\`${s.names[0]}\` already exists. Use \`=\` to give it a new value, without the colon.` : "There is no new name on the left of `:=`. Use `=` instead.", s.line, s.names.length === 1 ? { label: "Change := to =", edits: [{ from: s.sign, to: s.sign + 2, text: "=" }] } : undefined);
        b.again = old.map(Boolean);
        const reuse = (i: number, t: Type, value?: Ex): Sym => {
          const o = old[i]!;
          if (value) want(value, t, o.type, `\`${o.name}\` holds ${called(o.type)}`, s.line); else if (!fits(t, o.type)) fail(`\`${o.name}\` holds ${called(o.type)}, but this gives ${called(t)}.`, s.line);
          if (o.sym.kind !== "value") fail(`\`${o.name}\` can’t be changed after it is made here.`, s.line);
          o.sym.mutated = true;
          return o.sym;
        };
        if (types[0] === "context" && s.names.length === 2) {
          const done = unique(`${s.names[0]}.Done()`);
          if (old.some(Boolean)) fail("Give this context and its cancel function new names.", s.line);
          b.syms = [s.names[0] === "_" ? { kind: "ctx", done } as Sym : declare(scope, s.names[0], "ctx", "context.Context", body, s.line, { done }), s.names[1] === "_" ? undefined : declare(scope, s.names[1], "cancel", "context.CancelFunc", body, s.line, { done })];
        } else if (s.names.length === 2 && s.values.length === 1) {
          if (v.k !== "recv") fail("Two names on the left need two values, or a receive such as `v, ok := <-ch`.", s.line);
          b.syms = s.names.map((n, i) => (n === "_" ? undefined : old[i] ? reuse(i, i ? "bool" : types[0]) : declare(scope, n, "value", i ? "bool" : types[0], body, s.line)));
        } else {
          if (s.names.length !== s.values.length) fail(`There are ${s.names.length} names but ${s.values.length} values.`, s.line);
          b.syms = s.names.map((n, i) => (old[i] ? reuse(i, types[i], s.values[i]) : define(scope, n, s.values[i], "", body, s.line)));
        }
        break;
      }
      case "const": {
        const t = resolve(scope, s.value, body);
        if (s.type) want(s.value, t, known(s.type, s.line), `\`${s.name}\` holds ${called(s.type)}`, s.line);
        b.syms = [declare(scope, s.name, "value", s.type || t, body, s.line, { fixed: true }, true)];
        break;
      }
      case "var": {
        if (s.type) known(s.type, s.line);
        if (s.value) resolve(scope, s.value, body);
        const repeat = s.names.find((n) => scope.names.has(n));
        if (repeat) fail(`\`${repeat}\` already exists. Give one of them another name.`, s.line);
        b.syms = s.names.map((n) => define(scope, n, s.value, s.type, body, s.line));
        break;
      }
      case "assign": {
        const t = resolve(scope, s.value, body);
        if (s.name === "_") break;
        const before = lookup(scope, s.name);
        if (!before) {
          const near = nearest(s.name, names(scope));
          if (!s.op && !near) fail(`\`${s.name}\` doesn’t exist yet. Use \`:=\` to make it.`, s.line, { label: "Change = to :=", edits: [{ from: s.sign, to: s.sign + 1, text: ":=" }] });
        }
        const used = before?.used;
        const { sym, type } = find(scope, s.name, body, s);
        b.sym = sym;
        b.type = type;
        if (sym.fixed) fail(`\`${s.name}\` is a constant, so it can’t be changed.`, s.line);
        if (sym.kind !== "value") fail(`\`${s.name}\` can’t be changed after it is made here.`, s.line);
        if (s.op) {
          if (!common(type, t) || !(isNumber(type) || (s.op === "+" && isText(type)))) {
            const sign = source.slice(s.sign, s.sign + 2);
            fail(`Go can’t use \`${sign}\` here: \`${s.name}\` is ${called(type)}${/^(\+\+|--)$/.test(sign) ? "" : ` and ${describe(s.value, t)}`}.`, s.line);
          }
        } else want(s.value, t, type, `\`${s.name}\` holds ${called(type)}`, s.line);
        sym.mutated = true;
        // Giving it a value doesn't count as using it.
        before!.used = used!;
        break;
      }
      case "send": {
        const t = resolve(scope, s.ch, body);
        if (!isChan(t)) fail(`You can only send on a channel, but ${describe(s.ch, t)}.`, s.line);
        if (!canSendOn(t)) fail(`\`${text(s.ch)}\` is a \`${t}\` here, so this function may only receive from it.`, s.line);
        want(s.value, resolve(scope, s.value, body), elem(t), `\`${text(s.ch)}\` carries \`${elem(t)}\` values`, s.line);
        break;
      }
      case "expr": {
        const t = resolve(scope, s.e, body);
        if (s.e.k === "call" && t && s.e.fn.k === "path") fail(`Nothing happens with the result of \`${text(s.e.fn)}\`. Put it in a variable, or print it.`, s.line);
        break;
      }
      case "go": b.site = bindSite(scope, s.call as Extract<Ex, { k: "call" }>, body, "go"); break;
      case "defer": {
        const call = s.call as Extract<Ex, { k: "call" }>;
        if (call.fn.k === "path" && call.fn.name === "Go") fail("`wg.Go` can’t be deferred here.", s.line);
        resolve(scope, call, body);
        break;
      }
      case "for": {
        const inner: Scope = { names: new Map(), up: scope };
        if (s.range) {
          const { over } = s.range;
          const t = resolve(scope, over, body);
          const [first, second] = s.range.names;
          if (s.range.names.length > 2) fail("`range` gives at most two values.", s.line);
          const each: [Type, Type?] = isChan(t) ? [elem(t)] : t.startsWith("[]") ? ["int", t.slice(2)] : isInt(t) ? [settled(t)] : fail(`\`range\` works on channels, lists and whole numbers here, but ${describe(over, t)}.`, s.line);
          if (isChan(t) && !canReceiveFrom(t)) fail(`\`${text(over)}\` is a \`${t}\` here, so this function may only send on it.`, s.line);
          if (second && !each[1]) fail(`\`range ${text(over)}\` gives only one value each time.`, s.line);
          rounds++;
          b.syms = [first, second].slice(0, s.range.names.length).map((n, i) => (n === "_" ? undefined : declare(inner, n, "value", each[i]!, body, s.line)));
        } else rounds++;
        if (s.init) one(inner, s.init, body);
        if (s.cond) condition(inner, s.cond, body, "for");
        if (s.post) { one(inner, s.post, body); const { sym } = s.post as Bound<St>; if (sym) sym.mutated = false; }
        walk(inner, s.body, body);
        rounds--;
        break;
      }
      case "if": {
        const inner: Scope = { names: new Map(), up: scope };
        if (s.init) one(inner, s.init, body);
        condition(inner, s.cond, body, "if");
        walk(inner, s.then, body);
        if (s.else) walk(inner, s.else, body);
        break;
      }
      case "switch": {
        const inner: Scope = { names: new Map(), up: scope };
        if (s.init) one(inner, s.init, body);
        const tag = s.tag && resolve(inner, s.tag, body);
        if (s.arms.filter((a) => !a.values).length > 1) fail("A `switch` can have only one `default`.", s.line);
        for (const { values, body: code } of s.arms) {
          for (const v of values ?? []) {
            const t = resolve(inner, v, body);
            if (s.tag ? !common(tag!, t) : !isBool(t)) fail(s.tag ? `This case can never match: ${describe(s.tag, tag!)} and ${describe(v, t)}.` : `Each case needs something that is true or false, but ${describe(v, t)}.`, v.line);
          }
          walk(inner, code, body);
        }
        break;
      }
      case "select":
        for (const c of s.cases) {
          const inner: Scope = { names: new Map(), up: scope };
          if (c.comm) one(inner, c.comm, body);
          walk(inner, c.body, body);
        }
        break;
      case "return": {
        const f = inside.at(-1)!;
        if (!s.value) { if (f.ret) fail(`\`${f.name}\` says it returns ${called(f.ret)}, so this \`return\` needs a value.`, s.line); break; }
        const t = resolve(scope, s.value, body);
        if (!f.ret) fail(f.name === "main" ? "`main` can’t return a value." : `\`${f.name}\` doesn’t say that it returns something. Write the type after its parentheses, like \`func ${/^\w+$/.test(f.name) ? f.name : ""}() int\`.`, s.line);
        want(s.value, t, f.ret, `\`${f.name}\` returns ${called(f.ret)}`, s.line);
        const kind = kindOf(f.ret);
        if (kind === "value") break;
        const v = s.value as Bound<Ex>;
        const sym = kind === "chan" ? (v.k === "id" ? v.sym : v.site?.gives) : undefined;
        if (!sym) return fail(kind === "chan" ? "Make the channel first, and return it by its name." : `Functions can’t return ${called(f.ret)} here.`, s.line);
        if (f.gives && f.gives !== sym) fail("This function has to return the same channel every time here.", s.line);
        f.gives = sym;
      }
    }
  }

  for (const s of globals) one(top, s, 0);
  // Go only complains about unused names inside functions.
  for (const b of top.names.values()) b.used = true;
  if (main.ret || main.params.length) fail("`main` can’t take or return values.", main.line);
  enter(main, "main", { names: new Map(), up: top }, main.body, "", main.end, 0);
  // A channel that a function returns goes by the caller's name when there are several, so that they can be told apart.
  for (const { sym, name } of aliases) if (all.some((o) => o !== sym && o.kind === "chan" && o.name === sym.name)) sym.key = unique(name);
  // Go reads functions that nobody calls too.
  for (const f of fns) if (!visited.has(f)) {
    const inner: Scope = { names: new Map(), up: top };
    f.params.forEach((p) => declare(inner, p.name, kindOf(known(p.type, f.line)), p.type, -1, f.line, { list: [], done: "" }, true));
    if (f.ret) known(f.ret, f.line);
    enter(f, f.name, inner, structuredClone(f.body), f.ret, f.end, -1);
  }
  const unused = binds.filter((b) => !b.used).sort((a, b) => a.line - b.line)[0];
  if (unused) fail(`\`${unused.name}\` is declared and not used. Go doesn’t allow that, so use it or remove it.`, unused.line);
  for (const s of all) if (s.round && s.kind === "value" && s.captured && s.mutated) fail(`Every round of the loop makes a new \`${s.name}\`, and goroutines share it. The sandbox can only show one of them, so declare it before the loop.`, s.line);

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
  /** The functions being written, innermost last: where the result goes, and which defers have been reached. */
  const routines: { into?: string; ret: Type; flags: string[] }[] = [];

  const fixed = (v: Val): Value => ({ get: () => v, constant: v });
  const map = (v: Value, f: (v: Val) => Val): Value => (v.constant !== undefined ? fixed(f(v.constant)) : { get: (env) => f(v.get(env)) });
  const temp = (v: Value, line: number, out: Stmt[]): Value => {
    if (v.constant !== undefined) return v;
    const into = `$${temps++}`;
    out.push({ do: "let", name: into, value: v.get, at: mark(line), quiet: true });
    return { get: (env) => env[into] };
  };
  const typeOfNode = (e: Ex): Type => (e as Bound<Ex>).type ?? "?";
  /** A value that ends up in a variable, channel or parameter of this type. A plain number becomes that many nanoseconds when a time is wanted. */
  const valueAs = (e: Ex, type: Type, pre: Stmt[]): Value => { const v = value(e, pre); return type === "time.Duration" && /^untyped (int|float)$/.test(typeOfNode(e)) ? map(v, (x) => Number(x) * NANO) : v; };
  /** The items of a list, which are written out in the source. */
  const itemsOf = (e: Ex): Value[] => {
    const list = e.k === "list" ? e.items : (e as Bound<Ex>).sym?.list;
    return (list ?? fail(`\`${text(e)}\` can’t be used as a list here.`, e.line)).map((i) => { const v = valueAs(i, typeOfNode(e).slice(2), []); return v.constant !== undefined ? v : fail("The values in a list have to be fixed here.", i.line); });
  };
  function value(e: Ex, pre: Stmt[]): Value {
    const { sym, value: ready, site } = e as Bound<Ex>;
    if (ready) return ready;
    switch (e.k) {
      case "lit": return fixed(e.v);
      case "id": {
        if (e.name === "nil" && !sym) return fixed(NIL);
        if (sym?.kind !== "value") return fail(`\`${e.name}\` can't be used as a value here.`, e.line);
        const key = sym!.key;
        if (shared(sym!)) { const into = `$${temps++}`; pre.push({ do: "read", mem: key, into, at: mark(e.line) }); return { get: (env) => env[into] }; }
        return sym!.constant !== undefined && !sym!.mutated ? fixed(sym!.constant) : { get: (env) => env[key] };
      }
      case "path":
        if (e.of === "time" && e.name in UNITS) return fixed(UNITS[e.name]);
        return fail(`\`${e.of}.${e.name}\` can’t be used as a value here.`, e.line);
      case "index": {
        const items = itemsOf(e.list);
        const at = value(e.i, pre);
        const label = mark(e.line);
        const pick = (i: Val) => (items[Number(i)] ?? (() => { throw new Unfit(`This list has ${items.length} item${items.length === 1 ? "" : "s"}, so there is no item ${i}. The first one is item 0. Go would panic here.`, label); })()).constant!;
        return at.constant !== undefined && items[Number(at.constant)] ? items[Number(at.constant)] : { get: (env) => pick(at.get(env)) };
      }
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
        const [ta, tb] = [typeOfNode(e.a), typeOfNode(e.b)];
        const type = common(ta, tb) ?? "?";
        const time = type === "time.Duration";
        // `2 * time.Second` only counts, but in `time.Second + 2` the 2 is a time as well.
        const scale = /^[*/]$/.test(e.op);
        const [a, b] = scale ? [value(e.a, pre), value(e.b, pre)] : [valueAs(e.a, type, pre), valueAs(e.b, type, pre)];
        const label = mark(e.line);
        const both = time && scale && ta === type && tb === type;
        const f = (x: Val, y: Val): Val => {
          if (/^[/%]$/.test(e.op) && Number(y) === 0 && isInt(type)) throw new Unfit("This divides by 0. Go would panic here.", label);
          if (e.op === "/" && !time) return isInt(type) ? Math.trunc(Number(x) / Number(y)) : Number(x) / Number(y);
          const v = OPS[e.op](x, y);
          return time && typeof v === "number" ? nanos(both ? (e.op === "*" ? v / NANO : v * NANO) : v) : v;
        };
        return a.constant !== undefined && b.constant !== undefined ? fixed(f(a.constant, b.constant)) : { get: (env) => f(a.get(env), b.get(env)) };
      }
      case "call": {
        const f = e.fn as Bound<Ex>;
        if (f.k === "path" && f.sym?.kind === "ctx" && f.name === "Err") { const into = `$${temps++}`; pre.push({ do: "err", ch: f.sym.done!, into, at: mark(e.line) }); return { get: (env) => env[into] }; }
        if (site) return (site.gives ? undefined : inline(site, e.line, pre)) ?? fail("This can’t be used as a value here.", e.line);
        const [first] = e.args;
        const convert = (to: Type) => map(value(first, pre), (v) => (to === "time.Duration" ? (typeOfNode(first) === to ? v : nanos(Number(v) * NANO)) : typeOfNode(first) === "time.Duration" ? Math.round(Number(v) / NANO) : isInt(to) ? Math.trunc(Number(v)) : v));
        if (isCall(e, "time", "Duration")) return convert("time.Duration");
        if (f.k === "path" && f.of === "fmt") return printed(e, pre);
        if (f.k === "id" && f.name === "len" && !isChan(typeOfNode(first))) return fixed(itemsOf(first).length);
        if (f.k === "id" && f.name === "cap") { const ch = channelOf(first, pre); return fixed(all.find((s) => s.key === ch)?.cap ?? 0); }
        if (f.k === "id" && f.name === "len") { const into = `$${temps++}`; pre.push({ do: "len", ch: channelOf(first, pre), into, at: mark(e.line) }); return { get: (env) => env[into] }; }
        if (f.k === "id" && isKnown(f.name)) return convert(f.name);
        return fail(`\`${text(e.fn)}\` can’t be used as a value here.`, e.line);
      }
      default: return fail("This value is not supported here.", e.line);
    }
  }
  /** The text that `Println`, `Printf`, `Sprintf` or `Sprint` makes. */
  function printed(e: Extract<Ex, { k: "call" }>, pre: Stmt[]): Value {
    const name = e.fn.k === "path" ? e.fn.name : "";
    const plain = /^(Println|Sprint)$/.test(name);
    const args = (plain ? e.args : e.args.slice(1)).map((a) => ({ type: typeOfNode(a), ...value(a, pre) }));
    let write: (env: Env) => string;
    if (plain) write = (env) => args.reduce((all, { get, type }, i) => all + (i && (name === "Println" || !(isText(type) || isText(args[i - 1].type))) ? " " : "") + shown(get(env), type), "");
    else {
      const { parts } = format(String((e.args[0] as Extract<Ex, { k: "lit" }>).v).replace(/\n$/, name === "Printf" ? "" : "\n"));
      write = (env) => { let n = 0; return parts.map((x) => (typeof x === "string" ? x : x.write(args[n].get(env), args[n++].type))).join(""); };
    }
    return args.every((a) => a.constant !== undefined) ? fixed(write({})) : { get: write };
  }
  function channelOf(e: Ex, pre: Stmt[]): string {
    const { sym, site } = e as Bound<Ex>;
    if (e.k === "id" && sym?.kind === "chan") return sym.key;
    if (site?.gives) { inline(site, e.line, pre); return site.gives.key; }
    if (e.k === "call" && e.fn.k === "path") {
      const f = e.fn as Bound<typeof e.fn>;
      if (f.sym?.kind === "ctx" && f.name === "Done") return f.sym.done!;
      if (f.of === "time" && f.name === "After") {
        const ch = `timer${timers++ || ""}@`;
        pre.push({ do: "after", ch, ms: asExpr(valueAs(e.args[0], "time.Duration", pre)), at: mark(e.line) });
        return ch;
      }
    }
    return fail(`\`${text(e)}\` can’t be used as a channel here.`, e.line);
  }
  const asExpr = (v: Value): Expr => v.constant ?? v.get;
  /** Reading a channel or shared memory is already a step, so storing the result is not another one. */
  const waits = (pre: Stmt[]) => pre.some((s) => s.do === "recv" || s.do === "read" || s.do === "len");

  function store(sym: Sym, v: Ex, line: number, out: Stmt[]) {
    const direct = v as Bound<Ex>;
    if (shared(sym)) { const w = valueAs(v, sym.type, out); out.push({ do: "write", mem: sym.key, value: asExpr(w), at: mark(line) }); return; }
    if (v.k === "recv") { out.push({ do: "recv", ch: channelOf(v.ch, out), into: sym.key, at: mark(line) }); return; }
    if (v.k === "id" && direct.sym && shared(direct.sym)) { out.push({ do: "read", mem: direct.sym.key, into: sym.key, at: mark(line) }); return; }
    const w = valueAs(v, sym.type, out);
    if (w.constant !== undefined && !sym.mutated && v.k === "lit") sym.constant = w.constant;
    out.push({ do: "let", name: sym.key, value: asExpr(w), at: mark(line), quiet: v.k === "lit" || waits(out) });
  }
  function make(sym: Sym, v: Extract<Ex, { k: "make" }>, line: number, out: Stmt[]) {
    const cap = v.cap ? value(v.cap, out).constant : 0;
    if (typeof cap !== "number") return fail("The buffer size has to be a fixed number here.", line);
    if (cap < 0) return fail("A buffer can’t be smaller than 0.", line);
    sym.cap = cap;
    out.push({ do: "make", ch: sym.key, cap, zero: sym.zero, at: mark(line) });
  }
  /** A WaitGroup or Mutex that every round of a loop starts afresh. */
  const renew = (sym: Sym, line: number, out: Stmt[]) => { if (sym.round) out.push({ do: "fresh", what: sym.key, at: mark(line) }); };
  function initial(sym: Sym | undefined, v: Ex, line: number, out: Stmt[]) {
    if (!sym) {
      // Another name for something that exists already. A function that returns a channel still has to run.
      if (typeOfNode(v) === "func" || typeOfNode(v).startsWith("[]") || (v.k === "id" && !["value"].includes((v as Bound<Ex>).sym?.kind ?? ""))) return;
      if (isChan(typeOfNode(v))) { if ((v as Bound<Ex>).site) channelOf(v, out); return; }
      value(v, out);
      return;
    }
    if (v.k === "make") return make(sym, v, line, out);
    if (sym.kind === "wg" || sym.kind === "mutex") return renew(sym, line, out);
    if (sym.kind === "list" || sym.kind === "func") return;
    if (sym.kind === "chan" && v.k === "id") { out.push({ do: "nil", ch: sym.key, at: mark(line) }); return; }
    if (sym.kind === "chan" && v.k === "call") { out.push({ do: "after", ch: sym.key, ms: asExpr(valueAs(v.args[0], "time.Duration", out)), at: mark(line) }); return; }
    if (shared(sym)) {
      const pre: Stmt[] = [];
      const w = valueAs(v, sym.type, pre);
      if (w.constant !== undefined) { mem[sym.key] = w.constant; return; }
      mem[sym.key] = 0;
    }
    store(sym, v, line, out);
  }
  /** The whole code of a function. */
  function routine(site: Pick<Site, "body" | "ret">, line: number, into?: string): Stmt[] {
    const returns = (s: St): boolean => s.k === "return" || [s.k === "for" ? s.body : s.k === "if" ? [...s.then, ...(s.else ?? [])] : s.k === "select" ? s.cases.flatMap((c) => c.body) : s.k === "switch" ? s.arms.flatMap((a) => a.body) : []].flat().some(returns);
    let early = false;
    for (const s of site.body) { if (s.k === "defer") (s as Bound<St>).sure = !early; early ||= returns(s); }
    const me = { into, ret: site.ret, flags: [] as string[] };
    routines.push(me);
    const out = block(site.body, []);
    routines.pop();
    return [...me.flags.map((name): Stmt => ({ do: "let", name, value: false, at: mark(line), quiet: true })), ...out];
  }
  /** Works out what a function gets passed. */
  function pass(site: Site, line: number, pre: Stmt[]): Record<string, Expr> {
    return Object.fromEntries(site.params.flatMap(({ sym, value: v }) => {
      if (!sym) { channelOf(v, pre); return []; }
      if (shared(sym)) fail(`\`${sym.name}\` can’t be shared with a goroutine started inside this function. Copy it into a new variable first.`, line);
      return [[sym.key, asExpr(valueAs(v, sym.type, pre))]];
    }));
  }
  /** A plain call. The code of the function runs right here. */
  function inline(site: Site, line: number, out: Stmt[], later = out): Value | undefined {
    for (const [name, v] of Object.entries(pass(site, line, out))) out.push({ do: "let", name, value: v, at: mark(line), quiet: true });
    const into = site.ret && !site.gives ? `$${temps++}` : undefined;
    later.push({ do: "call", body: routine(site, line, into) });
    return into ? { get: (env) => env[into] } : undefined;
  }
  const started: { stmt: Extract<Stmt, { do: "go" }>; base: string }[] = [];
  function spawn(site: Site, line: number, loops: Frame[], wg?: string): Stmt[] {
    const pre: Stmt[] = [];
    const env = pass(site, line, pre);
    const base = tags.get(line) ?? comments.get(line) ?? site.fn ?? "g#";
    const stmt: (typeof started)[number]["stmt"] = { do: "go", name: base.includes("#") || !loops.some((f) => f.loop) ? base : `${base} #`, body: routine(site, line), env, wg, at: mark(line), end: mark(site.end) };
    started.push({ stmt, base });
    return [...pre, stmt];
  }
  /** A short comment after `go` names the goroutine: `go func() { // worker` */
  const comments = new Map(toks.filter((t) => t.t === "comment").map((t) => [t.line, t.v.slice(2).trim()] as const).filter(([, v]) => /^[A-Za-z]\w{0,11} ?#?$/.test(v)));

  function call(e: Extract<Ex, { k: "call" }>, frames: Frame[], out: Stmt[]) {
    const fn = e.fn as Bound<Ex>;
    const { line } = e;
    const { site } = e as Bound<Ex>;
    if (site && !(fn.k === "path" && fn.name === "Go")) { inline(site, line, out); return; }
    if (fn.k === "id") {
      if (fn.name === "close") { const ch = channelOf(e.args[0], out); out.push({ do: "close", ch, at: mark(line) }); return; }
      if (fn.sym?.kind === "cancel") { out.push({ do: "cancel", ch: fn.sym.done!, at: mark(line) }); return; }
      return fail(`Nothing happens with the result of \`${fn.name}\`. Put it in a variable, or print it.`, line);
    }
    if (fn.k !== "path") return fail("This call is not supported here.", line);
    const { sym, name } = fn;
    if (sym?.kind === "wg") {
      if (name === "Add") { const n = value(e.args[0], out).constant; if (typeof n !== "number") return fail("`Add` needs a fixed number here.", line); out.push({ do: "wg.add", wg: sym.key, n, at: mark(line) }); return; }
      if (name === "Done") { out.push({ do: "wg.done", wg: sym.key, at: mark(line) }); return; }
      if (name === "Wait") { out.push({ do: "wg.wait", wg: sym.key, at: mark(line) }); return; }
      if (name === "Go") { out.push(...spawn(site!, line, frames, sym.key)); return; }
    }
    if (sym?.kind === "mutex" && (name === "Lock" || name === "Unlock")) { out.push({ do: name === "Lock" ? "lock" : "unlock", mu: sym.key, at: mark(line) }); return; }
    if (fn.of === "fmt") { out.push({ do: "print", value: asExpr(printed(e, out)), at: mark(line), ...(name === "Println" ? {} : { text: name }) }); return; }
    if (fn.of === "time" && name === "Sleep") { out.push({ do: "sleep", ms: asExpr(valueAs(e.args[0], "time.Duration", out)), at: mark(line) }); return; }
    fail(`\`${fn.of}.${name}\` is not supported here.`, line);
  }

  function block(code: St[], frames: Frame[]): Stmt[] {
    return code.flatMap((s) => { const out: Stmt[] = []; emit(s, frames, out); return out; });
  }
  function emit(s: St, frames: Frame[], out: Stmt[]) {
    const { sym, syms, site, again, sure } = s as Bound<St>;
    const { line } = s;
    switch (s.k) {
      case "define": {
        const [v] = s.values;
        if (v.k === "call" && v.fn.k === "path" && v.fn.of === "context") {
          out.push({ do: "ctx", ch: syms![0]!.done!, ms: v.fn.name === "WithTimeout" ? asExpr(valueAs(v.args[1], "time.Duration", out)) : undefined, at: mark(line) });
        } else if (s.names.length === 2 && s.values.length === 1 && v.k === "recv") {
          for (const x of syms!) if (x && shared(x)) fail(`Other goroutines share \`${x.name}\`. Receive into a new variable first, and then copy it.`, line);
          out.push({ do: "recv", ch: channelOf(v.ch, out), into: syms![0]?.key, ok: syms![1]?.key, at: mark(line) });
        } else s.values.forEach((v, i) => (again![i] && syms![i] ? store(syms![i]!, v, line, out) : initial(syms![i], v, line, out)));
        break;
      }
      case "const": { const c = syms![0]!; c.constant = valueAs(s.value, c.type, []).constant ?? fail("A constant has to have a fixed value.", line); break; }
      case "var":
        for (const v of syms!) {
          if (s.value) initial(v, s.value, line, out);
          else if (v?.kind === "chan") out.push({ do: "nil", ch: v.key, at: mark(line) });
          else if (v?.kind === "wg" || v?.kind === "mutex") renew(v, line, out);
          else if (v?.kind === "value") {
            if (shared(v)) mem[v.key] = v.zero ?? 0;
            else out.push({ do: "let", name: v.key, value: v.zero ?? 0, at: mark(line), quiet: true });
          }
        }
        break;
      case "assign": {
        if (!sym) { value(s.value, out); break; }
        const now: Ex = s.op ? { k: "bin", op: s.op, a: { k: "id", name: s.name, sym, type: sym.type, line, from: s.from, to: s.to } as Ex, b: s.value, type: sym.type, line, from: s.from, to: s.to } as Ex : s.value;
        const before = out.length;
        store(sym, now, line, out);
        const last = out.at(-1)!;
        if (last.do === "let" && s.op && s.value.k === "lit") last.quiet = true;
        if (out.length === before) fail("This assignment is not supported here.", line);
        break;
      }
      case "send": { const v = valueAs(s.value, elem(typeOfNode(s.ch)), out); out.push({ do: "send", ch: channelOf(s.ch, out), value: asExpr(v), at: mark(line) }); break; }
      case "expr":
        if (s.e.k === "recv") out.push({ do: "recv", ch: channelOf(s.e.ch, out), at: mark(line) });
        else if (s.e.k === "call") call(s.e, frames, out);
        else fail("This line has no effect.", line);
        break;
      case "go": out.push(...spawn(site!, line, frames)); break;
      case "defer": {
        if (frames.some((f) => f.loop)) fail("A `defer` in a loop waits until the whole function ends, not until the round ends. The sandbox can’t show that. Put the inside of the loop into a function of its own.", line);
        const body: Stmt[] = [];
        const c = s.call as Extract<Ex, { k: "call" }>;
        const inner = (c as Bound<Ex>).site;
        // The values are worked out now, and only the call itself waits.
        if (inner) inline(inner, line, out, body);
        else {
          const prints = c.fn.k === "path" && c.fn.of === "fmt";
          call(prints ? { ...c, args: c.args.map((a) => ({ ...a, value: temp(value(a, out), line, out) })) } : c, frames, body);
        }
        if (sure) { out.push({ do: "defer", body }); break; }
        // It may never be reached. A hidden flag remembers whether it was.
        const flag = `$${temps++}`;
        routines.at(-1)!.flags.push(flag);
        out.push({ do: "let", name: flag, value: true, at: mark(line), quiet: true }, { do: "defer", body: [{ do: "if", when: (env) => !!env[flag], then: body }] });
        break;
      }
      case "switch": {
        if (s.init) emit(s.init, frames, out);
        const tag = s.tag && temp(value(s.tag, out), line, out);
        const inner = [...frames, { loop: false }];
        const arms = s.arms.map(({ line, values, body }) => {
          const tests = values?.map((v) => {
            const pre: Stmt[] = [];
            const x = tag ? valueAs(v, typeOfNode(s.tag!), pre) : value(v, pre);
            if (pre.length) fail("A case can’t wait or read a shared variable here. Put the value in a variable first.", line);
            return tag ? (env: Env) => tag.get(env) === x.get(env) : (env: Env) => !!x.get(env);
          });
          return { when: tests && ((env: Env) => tests.some((t) => t(env))), body: block(body, inner) };
        });
        out.push({ do: "switch", arms: [...arms.filter((a) => a.when), ...arms.filter((a) => !a.when)] });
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
          if (m.k === "send") { const v = valueAs(m.value, elem(typeOfNode(m.ch)), out); cases.push({ send: channelOf(m.ch, out), value: asExpr(v), at: mark(c.line), body: block(c.body, inner) }); continue; }
          const e = m.k === "expr" ? m.e : m.k === "define" ? m.values[0] : fail("A case has to send or receive.", c.line);
          if (e.k !== "recv") return fail("A case has to send or receive.", c.line);
          const names = (m as Bound<St>).syms ?? [];
          cases.push({ recv: channelOf(e.ch, out), into: names[0]?.key, ok: names[1]?.key, at: mark(c.line), body: block(c.body, inner) });
        }
        out.push({ do: "select", cases, default: other, at: mark(line) });
        break;
      }
      case "return": {
        const { into, ret } = routines.at(-1)!;
        if (s.value && isChan(ret)) { if ((s.value as Bound<Ex>).site) channelOf(s.value, out); }
        else if (s.value) { const v = valueAs(s.value, ret, out); if (into) out.push({ do: "let", name: into, value: asExpr(v), at: mark(line), quiet: true }); }
        out.push({ do: "return" });
        break;
      }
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
      if (typeOfNode(over).startsWith("[]")) {
        const items = itemsOf(over).map((v) => v.constant!);
        const [index, item] = syms;
        const as = index?.key ?? `$${temps++}`;
        const body = block(s.body, inner);
        if (item) body.unshift({ do: "let", name: item.key, value: (env) => items[Number(env[as])], at: mark(line), quiet: true });
        out.push({ do: "repeat", times: items.length, as, body });
      } else if (isChan(typeOfNode(over))) {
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
  const body = routine({ body: [...globals, ...main.body], ret: "" }, main.line);
  const end = mark(main.end);
  // Two goroutines never share a name. When a name comes up more than once, each one gets a number.
  for (const { stmt, base } of started) if (base === "main" || (!base.includes("#") && started.filter((o) => o.base === base).length > 1)) stmt.name = `${base} #`;
  return { source, at, main: body, start, end, mem, channelNames: [...channelNames] };
}

const OPS: Record<string, (a: Val, b: Val) => Val> = {
  "+": (a, b) => (typeof a === "string" ? a + String(b) : Number(a) + Number(b)),
  "-": (a, b) => Number(a) - Number(b),
  "*": (a, b) => Number(a) * Number(b),
  "/": (a, b) => Number(a) / Number(b),
  "%": (a, b) => Number(a) % Number(b),
  "==": (a, b) => a === b, "!=": (a, b) => a !== b,
  "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b,
  "&&": (a, b) => !!a && !!b, "||": (a, b) => !!a || !!b,
};

