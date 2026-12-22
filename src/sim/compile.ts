import { sourceOf } from "./source";
import type { Env, Expr, Label, Program, SelectCase, Stmt } from "./types";

type Simple = Exclude<Stmt, { do: "go" | "range" | "repeat" | "forever" | "defer" | "if" | "break" | "continue" | "return" | "select" | "switch" | "call" }>;

/** Flat instructions. Everything after the first four is control flow and takes no time. */
export type Instr =
  | Simple
  | { do: "go"; name: Expr; block: number; env?: Record<string, Expr>; wg?: string; at: Label }
  | { do: "range"; ch: string; into?: string; exit: number; at: Label }
  | { do: "select"; cases: (SelectCase & { to: number })[]; default?: { at: Label; to: number }; at: Label; text?: string }
  | { do: "jump"; to: number }
  | { do: "unless"; when: (env: Env) => boolean; to: number }
  | { do: "count"; slot: string; times: Expr; as?: string; exit: number }
  | { do: "reset"; slot: string };

export interface Block { code: Instr[]; end?: Label; wg?: string }
export interface Compiled { blocks: Block[]; program: Program }

export const isSilent = (i: Instr) =>
  i.do === "jump" || i.do === "unless" || i.do === "count" || i.do === "reset" || i.do === "after" || i.do === "fresh" || (i.do === "let" && !!i.quiet);

/** Where control can go from here. */
export function targets(i: Instr, pc: number): number[] {
  switch (i.do) {
    case "jump": return [i.to];
    case "unless": return [pc + 1, i.to];
    case "count": case "range": return [pc + 1, i.exit];
    case "select": return [...i.cases.map((c) => c.to), ...(i.default ? [i.default.to] : [])];
    default: return [pc + 1];
  }
}

/** Whether code that starts here can still get to use this channel. */
export function reaches(blocks: Block[], block: number, from: number, ch: string, seen = new Set<string>()): boolean {
  const { code } = blocks[block];
  const todo = [from];
  while (todo.length) {
    const pc = todo.pop()!;
    if (pc >= code.length || seen.has(`${block}/${pc}`)) continue;
    seen.add(`${block}/${pc}`);
    const i = code[pc];
    if ("ch" in i && i.ch === ch) return true;
    if (i.do === "select" && i.cases.some((c) => ("send" in c ? c.send : c.recv) === ch)) return true;
    if (i.do === "go" && reaches(blocks, i.block, 0, ch, seen)) return true;
    todo.push(...targets(i, pc));
  }
  return false;
}

const cache = new WeakMap<Program, Compiled>();

export function compile(program: Program): Compiled {
  const hit = cache.get(program);
  if (hit) return hit;

  const { at } = sourceOf(program);
  const known = (label?: Label) => {
    if (label && !at[label]) throw new Error(`No line is tagged //@${label}`);
  };
  const blocks: Block[] = [];
  let slots = 0;

  function block(body: Stmt[], end?: Label, wg?: string): number {
    known(end);
    const code: Instr[] = [];
    const id = blocks.push({ code, end, wg }) - 1;
    /** Enclosing loops, innermost last. Jumps out of each are filled in when the loop ends. */
    let loops: { head: number; exits: number[] }[] = [];
    /** Jumps out of each enclosing select or switch. */
    let selects: number[][] = [];
    let returns: number[] = [];
    let defers: Stmt[][] = [];
    /** A whole function: its returns lead to its end, and that is where its defers run. */
    const routine = (body: Stmt[]) => {
      const outer = { loops, selects, returns, defers };
      loops = []; selects = []; returns = []; defers = [];
      emit(body);
      const [ends, last] = [returns, defers];
      ends.forEach((i) => land(i));
      last.reverse().forEach(emit);
      ({ loops, selects, returns, defers } = outer);
    };
    const jump = (to = -1) => code.push({ do: "jump", to }) - 1;
    const land = (i: number, to = code.length) => {
      const instr = code[i];
      if (instr.do === "jump" || instr.do === "unless") instr.to = to;
      else if (instr.do === "range" || instr.do === "count") instr.exit = to;
    };
    const loop = (head: number, body: Stmt[], exits: number[]) => {
      loops.push({ head, exits });
      emit(body);
      jump(head);
      loops.pop()!.exits.forEach((i) => land(i));
    };

    function emit(stmts: Stmt[]) {
      for (const s of stmts) {
        if ("at" in s) known(s.at);
        switch (s.do) {
          case "go":
            code.push({ do: "go", name: s.name, block: block(s.body, s.end, s.wg), env: s.env, wg: s.wg, at: s.at });
            break;
          case "range": {
            const head = code.push({ do: "range", ch: s.ch, into: s.into, exit: -1, at: s.at }) - 1;
            loop(head, s.body, [head]);
            break;
          }
          case "repeat": {
            const slot = `#${slots++}`;
            code.push({ do: "reset", slot });
            const head = code.push({ do: "count", slot, times: s.times, as: s.as, exit: -1 }) - 1;
            loop(head, s.body, [head]);
            break;
          }
          case "forever":
            loop(code.length, s.body, []);
            break;
          case "if": {
            const skip = code.push({ do: "unless", when: s.when, to: -1 }) - 1;
            emit(s.then);
            if (s.else) {
              const done = jump();
              land(skip);
              emit(s.else);
              land(done);
            } else land(skip);
            break;
          }
          case "break": {
            const exits = s.select ? selects.at(-1) : loops.at(-1 - (s.outer ?? 0))?.exits;
            if (!exits) throw new Error("break outside a loop");
            exits.push(jump());
            break;
          }
          case "continue": {
            const loop = loops.at(-1 - (s.outer ?? 0));
            if (!loop) throw new Error("continue outside a loop");
            jump(loop.head);
            break;
          }
          case "call":
            routine(s.body);
            break;
          case "switch": {
            const done: number[] = [];
            selects.push(done);
            for (const { when, body } of s.arms) {
              const skip = when && code.push({ do: "unless", when, to: -1 }) - 1;
              emit(body);
              done.push(jump());
              if (skip !== undefined) land(skip);
            }
            selects.pop();
            done.forEach((i) => land(i));
            break;
          }
          case "return":
            returns.push(jump());
            break;
          case "defer":
            defers.push(s.body);
            break;
          case "select": {
            const instr = { do: "select" as const, at: s.at, text: s.text, cases: s.cases.map((c) => ({ ...c, to: -1 })), default: s.default && { at: s.default.at, to: -1 } };
            code.push(instr);
            const done: number[] = [];
            selects.push(done);
            const branch = (b: { at: Label; to: number }, body: Stmt[] = []) => {
              known(b.at);
              b.to = code.length;
              emit(body);
              done.push(jump());
            };
            s.cases.forEach((c, i) => branch(instr.cases[i], c.body));
            if (instr.default) branch(instr.default, s.default?.body);
            selects.pop();
            done.forEach((i) => land(i));
            break;
          }
          default:
            code.push(s);
        }
      }
    }
    routine(body);
    return id;
  }

  known(program.start);
  // Reserve block 0 for main, then compile. Nested goroutines follow.
  block(program.main, program.end);
  const compiled = { blocks, program };
  cache.set(program, compiled);
  return compiled;
}
