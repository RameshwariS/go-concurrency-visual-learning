/** Reads the part of Go that the simulator knows into a syntax tree. */

/** A small change to the text that would put a mistake right. Positions count from the start of the source. */
export interface Fix { label: string; edits: { from: number; to: number; text: string }[] }

export class GoError extends Error {
  constructor(message: string, readonly line: number, readonly fix?: Fix) { super(message); }
}

export interface Tok { t: "id" | "num" | "str" | "op" | "nl" | "comment" | "eof"; v: string; line: number; from: number; to: number }

type Node<T> = T & { line: number; from: number; to: number };
export type Ex = Node<
  /** `type` is set when the value alone doesn't tell, as with `struct{}{}`. */
  | { k: "lit"; v: number | string | boolean; type?: string }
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
  | { k: "index"; list: Ex; i: Ex }
  | { k: "func"; params: Param[]; ret: string; body: St[]; end: number }
>;
/** `rest` marks `nums ...int`, which takes all the values that are left. `from` and `to` are where its type is. */
export interface Param { name: string; type: string; rest?: boolean; from: number; to: number }
export type Case = { line: number; comm: St | null; body: St[] };
/** `values` is null for `default`. */
export type Arm = { line: number; values: Ex[] | null; body: St[] };
export type St = Node<
  /** `sign` is where the `:=` or the `=` is. */
  | { k: "define"; names: string[]; values: Ex[]; sign: number }
  | { k: "const"; name: string; type: string; value: Ex }
  | { k: "var"; names: string[]; type: string; value?: Ex }
  | { k: "assign"; name: string; op: string; value: Ex; sign: number }
  | { k: "send"; ch: Ex; value: Ex }
  | { k: "expr"; e: Ex }
  | { k: "go" | "defer"; call: Ex }
  | { k: "for"; label?: string; init?: St; cond?: Ex; post?: St; range?: { names: string[]; over: Ex }; body: St[] }
  | { k: "if"; init?: St; cond: Ex; then: St[]; else?: St[] }
  | { k: "select"; cases: Case[] }
  | { k: "switch"; init?: St; tag?: Ex; arms: Arm[] }
  | { k: "return"; value?: Ex }
  | { k: "break" | "continue"; label?: string }
>;
export interface Fn { name: string; params: Param[]; ret: string; body: St[]; line: number; end: number }
export interface GoFile { fns: Fn[]; /** Variables and constants outside every function. */ globals: St[]; toks: Tok[] }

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
  const fail = (message: string, t: { line: number } = cur(), fix?: Fix): never => { throw new GoError(message, t.line, fix); };
  const add = (label: string, at: number, text: string): Fix => ({ label, edits: [{ from: at, to: at, text }] });
  const take = (v: string, why = "") => (is(v) ? ts[p++] : fail(`Expected \`${v}\`${why} but found ${show(cur())}.`));
  const eat = (v: string) => (is(v) ? (p++, true) : false);
  const ident = (what = "a name") => { const t = cur(); if (t.t !== "id" || isKeyword(t.v)) fail(`Expected ${what} but found ${show(t)}.`); p++; return t.v; };
  const node = <T extends object>(start: Tok, n: T): Node<T> => ({ ...n, line: start.line, from: start.from, to: ts[p - 1].to });

  function type(): string {
    if (eat("<-")) { take("chan"); return `<-chan ${type()}`; }
    if (eat("chan")) return eat("<-") ? `chan<- ${type()}` : `chan ${type()}`;
    if (eat("*")) return `*${type()}`;
    if (eat("[")) { if (cur().t === "num" || is("...")) fail("Lists with a fixed size aren’t in the sandbox. Leave out the number: `[]int`."); take("]"); return `[]${type()}`; }
    if (is("struct")) { p++; take("{", " after struct"); if (!is("}")) fail("The sandbox doesn’t have structs with fields. Use separate variables instead."); take("}"); return "struct{}"; }
    if (eat("func")) { params(); result(); return "func"; }
    if (is("map")) fail("The sandbox doesn’t have maps. Use separate variables instead.");
    if (is("interface")) fail("The sandbox doesn’t have interfaces.");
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
      if (!is(",") && !is(")")) {
        const { from } = cur();
        const rest = eat("...");
        const t = rest ? `[]${type()}` : type();
        out.push(...waiting.map((name) => ({ name, type: t, rest, from, to: ts[p - 1].to })));
        waiting = [];
      }
      if (!eat(",")) break;
    }
    take(")");
    if (waiting.length) fail("Every parameter needs a name and a type.");
    return out;
  }

  /** What a function returns, written after its parentheses. Empty when it returns nothing. */
  function result(): string {
    if (is("{") || is(";") || is(",") || is(")") || is("}") || cur().t === "eof") return "";
    if (!eat("(")) return type();
    const t = is(")") ? "" : type();
    if (is(",") || cur().t === "id") fail("Functions can return only one value here.");
    take(")");
    return t;
  }

  const unclosed = (open: Tok) => fail(`The \`{\` on line ${open.line} is never closed.`, open, add("Add the missing }", source.length, "\n}"));
  /** Everything up to the closing brace, or up to the next `case`. */
  function statements(open: Tok, done: () => boolean): St[] {
    const out: St[] = [];
    while (!done()) {
      if (cur().t === "eof") unclosed(open);
      if (eat(";")) continue;
      out.push(...statement());
      if (!is("}") && !eat(";")) { if (cur().t === "eof") unclosed(open); fail(`Expected the end of the line but found ${show(cur())}.`); }
    }
    return out;
  }
  function block(after = ""): St[] {
    const open = cur();
    // Go puts an invisible end of the line in front of a brace that starts a new line.
    if (is(";") && ts[p + 1].v === "{" && ts[p + 1].t === "op") fail("In Go, the `{` has to be on the same line as what comes before it.", ts[p + 1], { label: "Move the { up", edits: [{ from: ts[p - 1].to, to: ts[p + 1].from, text: " " }] });
    take("{", after);
    const out = statements(open, () => is("}"));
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
    while (is("(") || is("[")) {
      if (eat("[")) { const i = expr(); if (is(":")) fail("Parts of a list aren’t in the sandbox. Use one item at a time."); take("]"); e = node(start, { k: "index", list: e, i }) as Ex; continue; }
      p++;
      const args: Ex[] = [];
      while (!is(")")) {
        args.push(expr());
        if (eat(",")) continue;
        if (is("...")) fail("Passing on a whole list with `...` isn’t supported here.");
        const next = cur();
        if (next.t === "num" || next.t === "str" || (next.t === "id" && !isKeyword(next.v))) fail("There is a comma missing between two values.", next, add("Add the comma", ts[p - 1].to, ","));
        break;
      }
      if (!is(")")) fail(`Expected \`)\` to close the call but found ${show(cur())}.`, cur(), is(";") || cur().t === "eof" ? add("Add the missing )", ts[p - 1].to, ")") : undefined);
      p++;
      e = node(start, { k: "call", fn: e, args }) as Ex;
    }
    return e;
  }

  function primary(): Ex {
    const start = cur();
    if (start.t === "num") { p++; return node(start, { k: "lit", v: Number(start.v), type: start.v.includes(".") ? "untyped float" : undefined }) as Ex; }
    if (start.t === "str") {
      p++;
      let v = start.v.slice(1, -1);
      if (start.v[0] !== "`") try { v = JSON.parse(start.v.replace(/\t/g, "\\t")) as string; } catch { fail("There is a `\\` in this text that the sandbox can’t read.", start); }
      return node(start, { k: "lit", v }) as Ex;
    }
    if (start.v === '"' || start.v === "`") fail(`This text never ends. It needs a \`${start.v}\` at the end too.`, start);
    if (start.v === "'") fail("In Go, text goes between double quotes, like `\"this\"`.", start);
    if (eat("(")) { const e = expr(); take(")"); return e; }
    if (eat("func")) { const ps = params(); const ret = result(); const body = block(); return node(start, { k: "func", params: ps, ret, body, end: ts[p - 1].line }) as Ex; }
    if (is("[")) {
      const t = type();
      take("{", ` after ${t}`);
      const items: Ex[] = [];
      while (!is("}")) { items.push(expr()); if (!eat(",")) break; }
      take("}");
      return node(start, { k: "list", type: t.slice(2), items }) as Ex;
    }
    if (is("struct")) { type(); take("{"); take("}"); return node(start, { k: "lit", v: "{}", type: "struct{}" }) as Ex; }
    if (is("map") || is("interface")) type();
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
      const sign = cur().from;
      take(":=");
      if (is("range")) { p++; const over = expr(); return node(start, { k: "for", range: { names: list, over }, body: [] }) as St; }
      const values = [expr()];
      while (eat(",")) values.push(expr());
      return node(start, { k: "define", names: list, values, sign }) as St;
    }
    if (eat("<-")) { const value = expr(); return node(start, { k: "send", ch: first, value }) as St; }
    const op = cur().v;
    if (op === "++" || op === "--" || /^[-+*/%]?=$/.test(op)) {
      if (first.k === "index") return fail("Lists can’t be changed in the sandbox. Send the value on a channel, or use separate variables.", start);
      if (first.k !== "id") return fail("Only a plain variable can be assigned to here.", start);
      const sign = ts[p++].from;
      const value = op === "++" || op === "--" ? (node(start, { k: "lit", v: 1 }) as Ex) : expr();
      return node(start, { k: "assign", name: first.name, op: op === "=" ? "" : op[0], value, sign }) as St;
    }
    return node(start, { k: "expr", e: first }) as St;
  }

  /** `var` or `const`, for one name or a list of them in parentheses. */
  function declaration(): St[] {
    const word = ts[p++].v as "var" | "const";
    const one = (): St => {
      const start = cur();
      const names = [ident()];
      while (eat(",")) names.push(ident());
      if (word === "const") {
        const t = is("=") ? "" : is(";") ? fail("A constant needs a value.") : type();
        take("=");
        if (names.length > 1) fail("Give each constant its own line here.", start);
        if (is("iota")) fail("`iota` is not supported here. Write the numbers out.");
        const value = expr();
        return node(start, { k: "const", name: names[0], type: t, value }) as St;
      }
      const t = is("=") ? "" : type();
      const value = eat("=") ? expr() : undefined;
      if (value && names.length > 1) fail("Give each variable its own `var` line here.", start);
      return node(start, { k: "var", names, type: t, value }) as St;
    };
    if (!eat("(")) return [one()];
    const out: St[] = [];
    while (!eat(")")) { if (eat(";")) continue; if (cur().t === "eof") fail("This list is never closed. It needs a `)`."); out.push(one()); if (!is(")")) take(";"); }
    return out;
  }

  function statement(): St[] { return is("var") || is("const") ? declaration() : [plain()]; }
  function plain(): St {
    const start = cur();
    if (start.t === "id" && !isKeyword(start.v) && ts[p + 1].v === ":" && ts[p + 1].t === "op") {
      p += 2;
      while (eat(";"));
      const s = plain();
      if (s.k !== "for") fail("Labels only work on `for` loops here.", start);
      return { ...s, label: start.v } as St;
    }
    if (is("go") || is("defer")) {
      const k = ts[p++].v as "go" | "defer";
      const call = expr();
      if (call.k !== "call") fail(`\`${k}\` needs a function call, so it has to end with \`()\`.`, { line: ts[p - 1].line }, add("Add ()", call.to, "()"));
      return node(start, { k, call }) as St;
    }
    if (eat("return")) {
      const value = is(";") || is("}") ? undefined : expr();
      if (is(",")) fail("Functions can return only one value here.");
      return node(start, { k: "return", value }) as St;
    }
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
      if (eat("else")) other = is("if") ? [plain()] : block();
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
    if (eat("switch")) {
      let init: St | undefined;
      let tag: Ex | undefined;
      if (!is("{")) {
        let head = simple();
        if (eat(";")) { init = head; if (!is("{")) head = simple(); }
        if (head !== init) tag = head.k === "expr" ? head.e : fail("A `switch` needs a value to compare.", start);
      }
      const open = cur();
      take("{");
      const arms: Arm[] = [];
      while (!is("}")) {
        if (eat(";")) continue;
        if (cur().t === "eof") unclosed(open);
        const line = cur().line;
        let values: Ex[] | null = null;
        if (eat("case")) { values = [expr()]; while (eat(",")) values.push(expr()); }
        else if (!eat("default")) fail(`Expected \`case\` or \`default\` but found ${show(cur())}.`);
        take(":");
        arms.push({ line, values, body: statements(open, () => is("case") || is("default") || is("}")) });
      }
      take("}");
      return node(start, { k: "switch", init, tag, arms }) as St;
    }
    if (eat("select")) {
      const open = cur();
      take("{");
      const cases: Case[] = [];
      while (!is("}")) {
        if (eat(";")) continue;
        if (cur().t === "eof") unclosed(open);
        const line = cur().line;
        let comm: St | null = null;
        if (eat("case")) comm = simple(); else if (!eat("default")) fail(`Expected \`case\` or \`default\` but found ${show(cur())}.`);
        take(":");
        const body = statements(open, () => is("case") || is("default") || is("}"));
        cases.push({ line, comm, body });
      }
      take("}");
      return node(start, { k: "select", cases }) as St;
    }
    if (is("type")) fail("The sandbox doesn’t have types of your own. Use separate variables instead.");
    if (is("goto") || is("fallthrough")) fail(`\`${cur().v}\` is not supported here.`);
    return simple();
  }

  const fns: Fn[] = [];
  const globals: St[] = [];
  while (cur().t !== "eof") {
    if (eat(";")) continue;
    if (eat("package")) { ident(); continue; }
    if (eat("import")) {
      if (eat("(")) while (!eat(")")) { if (cur().t === "eof") fail("The import list is never closed."); p++; }
      else p++;
      continue;
    }
    const start = cur();
    if (is("var") || is("const")) { globals.push(...declaration()); continue; }
    if (is("type")) fail("The sandbox doesn’t have types of your own. Use separate variables instead.");
    if (!eat("func")) fail(start.v === "}" ? "There is one `}` too many here." : "This line has to go inside a function, such as `func main()`.", start);
    if (is("(")) fail("The sandbox doesn’t have methods. Write a plain function instead.");
    const name = ident("a function name");
    const ps = params();
    const ret = result();
    const body = block();
    if (fns.some((f) => f.name === name)) fail(`There are two functions called \`${name}\`. Give one of them another name.`, start);
    fns.push({ name, params: ps, ret, body, line: start.line, end: ts[p - 1].line });
  }
  return { fns, globals, toks };
}
