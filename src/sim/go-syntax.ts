/** Reads the part of Go that the simulator knows into a syntax tree. */

export class GoError extends Error {
  constructor(message: string, readonly line: number) { super(message); }
}

export interface Tok { t: "id" | "num" | "str" | "op" | "nl" | "comment" | "eof"; v: string; line: number; from: number; to: number }

type Node<T> = T & { line: number; from: number; to: number };
export type Ex = Node<
  | { k: "lit"; v: number | string | boolean }
  | { k: "id"; name: string }
  /** A dotted name such as `wg.Done` or `time.Second`. */
  | { k: "path"; of: string; name: string }
  | { k: "call"; fn: Ex; args: Ex[] }
  | { k: "bin"; op: string; a: Ex; b: Ex }
  | { k: "un"; op: string; a: Ex }
  | { k: "recv"; ch: Ex }
  | { k: "make"; type: string; cap?: Ex }
  | { k: "list"; type: string; items: Ex[] }
  | { k: "zero"; type: string }
  | { k: "func"; params: Param[]; body: St[]; end: number }
>;
export interface Param { name: string; type: string }
export type Case = { line: number; comm: St | null; body: St[] };
export type St = Node<
  | { k: "define"; names: string[]; values: Ex[] }
  | { k: "var"; names: string[]; type: string; value?: Ex }
  | { k: "assign"; name: string; op: string; value: Ex }
  | { k: "send"; ch: Ex; value: Ex }
  | { k: "expr"; e: Ex }
  | { k: "go" | "defer"; call: Ex }
  | { k: "for"; label?: string; init?: St; cond?: Ex; post?: St; range?: { names: string[]; over: Ex }; body: St[] }
  | { k: "if"; init?: St; cond: Ex; then: St[]; else?: St[] }
  | { k: "select"; cases: Case[] }
  | { k: "return" }
  | { k: "break" | "continue"; label?: string }
>;
export interface Fn { name: string; params: Param[]; body: St[]; line: number; end: number }
export interface GoFile { fns: Fn[]; toks: Tok[] }

const KEYWORDS = new Set("package import func var const type struct interface map go defer return if else for range break continue select case default chan switch goto fallthrough".split(" "));
export const isKeyword = (word: string) => KEYWORDS.has(word);

const LEX = /[ \t\r]+|(\n)|(\/\/[^\n]*)|([A-Za-z_]\w*)|(\d+(?:\.\d+)?)|("(?:[^"\\\n]|\\.)*"|`[^`]*`)|(<-|:=|\+\+|--|&&|\|\||[=!<>+\-*/%]=|\.\.\.|[-+*/%&=<>!(){}[\],;:.])/y;

/** Never fails: text it does not know comes back as an "op", so half-typed code can still be colored. */
export function lex(source: string): Tok[] {
  const out: Tok[] = [];
  let line = 1;
  for (LEX.lastIndex = 0; LEX.lastIndex < source.length;) {
    const from = LEX.lastIndex;
    const m = LEX.exec(source);
    if (!m) { out.push({ t: "op", v: source[from], line, from, to: from + 1 }); LEX.lastIndex = from + 1; continue; }
    const t = (["nl", "comment", "id", "num", "str", "op"] as const)[m.slice(1).findIndex((x) => x !== undefined)];
    if (t) out.push({ t, v: m[0], line, from, to: LEX.lastIndex });
    if (t === "nl") line++;
  }
  out.push({ t: "eof", v: "", line, from: source.length, to: source.length });
  return out;
}

const endsStatement = (t?: Tok) => !!t && (t.t === "num" || t.t === "str" || (t.t === "id" && (!isKeyword(t.v) || /^(break|continue|return)$/.test(t.v))) || (t.t === "op" && /^(\)|\]|\}|\+\+|--)$/.test(t.v)));

const LEVELS = [["||"], ["&&"], ["==", "!=", "<", "<=", ">", ">="], ["+", "-"], ["*", "/", "%"]];

export function parseGo(source: string): GoFile {
  const toks = lex(source);
  // Go ends a statement at a newline only when the last token could finish one.
  const ts: Tok[] = [];
  for (const t of toks) {
    if (t.t === "comment") continue;
    if (t.t === "nl" || t.t === "eof") { if (endsStatement(ts.at(-1))) ts.push({ ...t, t: "op", v: ";" }); if (t.t === "eof") ts.push(t); }
    else ts.push(t);
  }
  let p = 0;
  const cur = () => ts[p];
  const is = (v: string) => cur().v === v && cur().t !== "str" && cur().t !== "eof";
  const show = (t: Tok) => (t.t === "eof" ? "the end of the code" : t.v === ";" ? "the end of the line" : `\`${t.v}\``);
  const fail = (message: string, t = cur()): never => { throw new GoError(message, t.line); };
  const take = (v: string, why = "") => (is(v) ? ts[p++] : fail(`Expected \`${v}\`${why} but found ${show(cur())}.`));
  const eat = (v: string) => (is(v) ? (p++, true) : false);
  const ident = (what = "a name") => { const t = cur(); if (t.t !== "id" || isKeyword(t.v)) fail(`Expected ${what} but found ${show(t)}.`); p++; return t.v; };
  const node = <T extends object>(start: Tok, n: T): Node<T> => ({ ...n, line: start.line, from: start.from, to: ts[p - 1].to });

  function type(): string {
    if (eat("<-")) { take("chan"); return `chan ${type()}`; }
    if (eat("chan")) { eat("<-"); return `chan ${type()}`; }
    if (eat("*")) return type();
    if (eat("[")) { take("]"); return `[]${type()}`; }
    if (eat("...")) return `[]${type()}`;
    if (eat("struct")) { take("{", " after struct"); take("}"); return "struct{}"; }
    if (eat("func")) { params(); return "func"; }
    const name = ident("a type");
    return eat(".") ? `${name}.${ident()}` : name;
  }

  function params(): Param[] {
    take("(");
    const out: Param[] = [];
    let waiting: string[] = [];
    while (!is(")")) {
      const name = ident("a parameter name");
      waiting.push(name);
      if (!is(",") && !is(")")) { const t = type(); out.push(...waiting.map((name) => ({ name, type: t }))); waiting = []; }
      if (!eat(",")) break;
    }
    take(")");
    if (waiting.length) fail("Every parameter needs a name and a type.");
    return out;
  }

  function block(): St[] {
    take("{");
    const out: St[] = [];
    while (!is("}")) {
      if (cur().t === "eof") fail("A `{` is never closed.");
      if (eat(";")) continue;
      out.push(statement());
      if (!is("}") && !eat(";")) fail(`Expected the end of the line but found ${show(cur())}.`);
    }
    take("}");
    return out;
  }

  function expr(level = 0): Ex {
    if (level === LEVELS.length) return unary();
    const start = cur();
    let a = expr(level + 1);
    while (cur().t === "op" && LEVELS[level].includes(cur().v)) { const op = ts[p++].v; const b = expr(level + 1); a = node(start, { k: "bin", op, a, b }) as Ex; }
    return a;
  }

  function unary(): Ex {
    const start = cur();
    if (eat("<-")) { const ch = unary(); return node(start, { k: "recv", ch }) as Ex; }
    for (const op of ["-", "!", "&"]) if (eat(op)) { const a = unary(); return node(start, { k: "un", op, a }) as Ex; }
    let e = primary();
    while (is("(")) {
      p++;
      const args: Ex[] = [];
      while (!is(")")) { args.push(expr()); if (!eat(",")) break; }
      take(")", " to close the call");
      e = node(start, { k: "call", fn: e, args }) as Ex;
    }
    return e;
  }

  function primary(): Ex {
    const start = cur();
    if (start.t === "num") { p++; return node(start, { k: "lit", v: Number(start.v) }) as Ex; }
    if (start.t === "str") { p++; return node(start, { k: "lit", v: start.v[0] === "`" ? start.v.slice(1, -1) : (JSON.parse(start.v) as string) }) as Ex; }
    if (eat("(")) { const e = expr(); take(")"); return e; }
    if (eat("func")) { const ps = params(); const body = block(); return node(start, { k: "func", params: ps, body, end: ts[p - 1].line }) as Ex; }
    if (is("[")) {
      const t = type();
      take("{", ` after ${t}`);
      const items: Ex[] = [];
      while (!is("}")) { items.push(expr()); if (!eat(",")) break; }
      take("}");
      return node(start, { k: "list", type: t.slice(2), items }) as Ex;
    }
    if (is("struct")) { type(); take("{"); take("}"); return node(start, { k: "lit", v: "{}" }) as Ex; }
    const name = ident("a value");
    if (name === "make" && eat("(")) {
      const t = type();
      const cap = eat(",") ? expr() : undefined;
      take(")");
      return node(start, { k: "make", type: t, cap }) as Ex;
    }
    if (name === "true" || name === "false") return node(start, { k: "lit", v: name === "true" }) as Ex;
    if (eat(".")) {
      const second = ident();
      if (name === "sync" && eat("{")) { take("}"); return node(start, { k: "zero", type: `sync.${second}` }) as Ex; }
      return node(start, { k: "path", of: name, name: second }) as Ex;
    }
    return node(start, { k: "id", name }) as Ex;
  }

  function simple(): St {
    const start = cur();
    const first = expr();
    if (is(",") || is(":=")) {
      const names = [first];
      while (eat(",")) names.push(expr());
      const list = names.map((n) => (n.k === "id" ? n.name : fail("Only plain names can go on the left of `:=`.", start)));
      if (is("=")) fail("Assigning several variables at once is not supported here. Use one line for each.");
      take(":=");
      if (is("range")) { p++; const over = expr(); return node(start, { k: "for", range: { names: list, over }, body: [] }) as St; }
      const values = [expr()];
      while (eat(",")) values.push(expr());
      return node(start, { k: "define", names: list, values }) as St;
    }
    if (eat("<-")) { const value = expr(); return node(start, { k: "send", ch: first, value }) as St; }
    const op = cur().v;
    if (op === "++" || op === "--" || /^[-+*/%]?=$/.test(op)) {
      if (first.k !== "id") return fail("Only a plain variable can be assigned to here.", start);
      p++;
      const value = op === "++" || op === "--" ? (node(start, { k: "lit", v: 1 }) as Ex) : expr();
      return node(start, { k: "assign", name: first.name, op: op === "=" ? "" : op[0], value }) as St;
    }
    return node(start, { k: "expr", e: first }) as St;
  }

  function statement(): St {
    const start = cur();
    if (start.t === "id" && !isKeyword(start.v) && ts[p + 1].v === ":" && ts[p + 1].t === "op") {
      p += 2;
      while (eat(";"));
      const s = statement();
      if (s.k !== "for") fail("Labels only work on `for` loops here.", start);
      return { ...s, label: start.v } as St;
    }
    if (eat("var")) {
      const names = [ident()];
      while (eat(",")) names.push(ident());
      const t = is("=") ? "" : type();
      const value = eat("=") ? expr() : undefined;
      if (value && names.length > 1) fail("Give each variable its own `var` line here.", start);
      return node(start, { k: "var", names, type: t, value }) as St;
    }
    if (is("go") || is("defer")) {
      const k = ts[p++].v as "go" | "defer";
      const call = expr();
      if (call.k !== "call") fail(`\`${k}\` needs a function call, so it has to end with \`()\`.`, start);
      return node(start, { k, call }) as St;
    }
    if (eat("return")) { if (!is(";") && !is("}")) fail("Functions that return values are not supported here."); return node(start, { k: "return" }) as St; }
    if (is("break") || is("continue")) {
      const k = ts[p++].v as "break" | "continue";
      const label = cur().t === "id" ? ts[p++].v : undefined;
      return node(start, { k, label }) as St;
    }
    if (eat("if")) {
      let init: St | undefined;
      let head = simple();
      if (eat(";")) { init = head; head = simple(); }
      if (head.k !== "expr") return fail("An `if` needs a condition.", start);
      const then = block();
      let other: St[] | undefined;
      if (eat("else")) other = is("if") ? [statement()] : block();
      return node(start, { k: "if", init, cond: head.e, then, else: other }) as St;
    }
    if (eat("for")) {
      if (is("{")) { const body = block(); return node(start, { k: "for", body }) as St; }
      if (eat("range")) { const over = expr(); const body = block(); return node(start, { k: "for", range: { names: [], over }, body }) as St; }
      const head = simple();
      if (head.k === "for") { const body = block(); return node(start, { ...head, body }) as St; }
      if (eat(";")) {
        const cond = is(";") ? undefined : expr();
        take(";");
        const post = simple();
        const body = block();
        return node(start, { k: "for", init: head, cond, post, body }) as St;
      }
      if (head.k !== "expr") return fail("A `for` needs a condition or a range.", start);
      const body = block();
      return node(start, { k: "for", cond: head.e, body }) as St;
    }
    if (eat("select")) {
      take("{");
      const cases: Case[] = [];
      while (!is("}")) {
        if (eat(";")) continue;
        const line = cur().line;
        let comm: St | null = null;
        if (eat("case")) comm = simple(); else if (!eat("default")) fail(`Expected \`case\` or \`default\` but found ${show(cur())}.`);
        take(":");
        const body: St[] = [];
        while (!is("case") && !is("default") && !is("}")) {
          if (cur().t === "eof") fail("A `{` is never closed.");
          if (eat(";")) continue;
          body.push(statement());
          if (!is("}") && !eat(";")) fail(`Expected the end of the line but found ${show(cur())}.`);
        }
        cases.push({ line, comm, body });
      }
      take("}");
      return node(start, { k: "select", cases }) as St;
    }
    for (const word of ["switch", "const", "type", "goto", "map", "interface"]) if (is(word)) fail(`\`${word}\` is not supported here.`);
    return simple();
  }

  const fns: Fn[] = [];
  while (cur().t !== "eof") {
    if (eat(";")) continue;
    if (eat("package")) { ident(); continue; }
    if (eat("import")) {
      if (eat("(")) while (!eat(")")) { if (cur().t === "eof") fail("The import list is never closed."); p++; }
      else p++;
      continue;
    }
    const start = cur();
    if (!eat("func")) fail(`Code has to go inside a function, but found ${show(start)}.`);
    const name = ident("a function name");
    const ps = params();
    if (!is("{")) fail("Functions that return values are not supported here.");
    const body = block();
    fns.push({ name, params: ps, body, line: start.line, end: ts[p - 1].line });
  }
  return { fns, toks };
}
