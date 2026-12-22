import { compile, type Instr } from "./compile";
import type { Label, Program, WaitKind, World } from "./types";

export interface WaitEdge {
  /** The goroutine that is stuck, and the thing it is stuck on. */
  g: number;
  on: string;
  kind: WaitKind;
  /** Who could free it, and the line where they would. Empty means nobody can. */
  needs: { g: number; at: Label }[];
}

function targets(i: Instr, pc: number): number[] {
  switch (i.do) {
    case "jump": return [i.to];
    case "unless": return [pc + 1, i.to];
    case "count": case "range": return [pc + 1, i.exit];
    case "select": return [...i.cases.map((c) => c.to), ...(i.default ? [i.default.to] : [])];
    default: return [pc + 1];
  }
}

/** Where `i` would free someone waiting on `name`, if it does. */
function frees(i: Instr, kind: WaitKind, name: string): Label[] {
  const receives = kind === "send" || kind === "select";
  const sends = kind === "recv" || kind === "select";
  if (kind === "wg") return i.do === "wg.done" && i.wg === name ? [i.at] : [];
  if (kind === "lock") return i.do === "unlock" && i.mu === name ? [i.at] : [];
  if (i.do === "select") return i.cases.flatMap((c) => (("send" in c ? sends && c.send === name : receives && c.recv === name) ? [c.at] : []));
  if (receives && (i.do === "recv" || i.do === "range") && i.ch === name) return [i.at];
  if (sends && (i.do === "send" || i.do === "close" || i.do === "cancel") && i.ch === name) return [i.at];
  return [];
}

/** For each blocked goroutine, finds the code that could still free it. */
export function waitGraph(program: Program, world: World): WaitEdge[] {
  const { blocks } = compile(program);
  const alive = world.goroutines.filter((g) => g.status === "blocked" || g.status === "ready");
  return world.goroutines.filter((g) => g.status === "blocked" && g.wait!.kind !== "sleep").flatMap((g) =>
    (g.wait!.on.length ? g.wait!.on : [""]).map((on): WaitEdge => {
      const kind = g.wait!.kind;
      const needs: WaitEdge["needs"] = [];
      if (!kind.startsWith("nil") && kind !== "select-empty") {
        // A lock can only be freed by the goroutine that holds it.
        const able = kind === "lock" ? alive.filter((o) => o.id === world.mutexes[on].holder) : alive;
        for (const o of able) {
          const { code, end, wg } = blocks[o.block];
          const seen = new Set<number>();
          const todo = o.id === g.id ? targets(code[o.pc], o.pc) : [o.pc];
          while (todo.length) {
            const pc = todo.pop()!;
            if (seen.has(pc)) continue;
            seen.add(pc);
            if (pc >= code.length) {
              if (kind === "wg" && wg === on && end) needs.push({ g: o.id, at: end });
              continue;
            }
            for (const at of frees(code[pc], kind, on)) needs.push({ g: o.id, at });
            todo.push(...targets(code[pc], pc));
          }
        }
      }
      return { g: g.id, on, kind, needs };
    }),
  );
}

/** Follows "waits for" links until they come back around. Null if they never do. */
export function findCycle(edges: WaitEdge[]): WaitEdge[] | null {
  const of = (g: number) => edges.filter((e) => e.g === g);
  function search(g: number, path: WaitEdge[]): WaitEdge[] | null {
    const start = path.findIndex((e) => e.g === g);
    if (start >= 0) return path.slice(start);
    for (const e of of(g)) for (const n of e.needs) {
      const found = search(n.g, [...path, e]);
      if (found) return found;
    }
    return null;
  }
  for (const e of edges) {
    const found = search(e.g, []);
    if (found) return found;
  }
  return null;
}
