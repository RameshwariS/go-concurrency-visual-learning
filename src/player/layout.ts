import type { Lane, Scene, Thing } from "@/scenarios/types";
import { compile, isSilent, type Instr } from "@/sim/compile";
import { own } from "@/sim/engine";
import type { Label, Program, Run } from "@/sim";

/** Where the first and last columns sit, as a fraction of the width. */
const FROM = 0.09;
const TO = 0.93;
const CHAR = 8.5;

interface Stop { node: string; at: Label; text: string }

/** Places every goroutine, channel, lock and variable of a run. Goroutines get rows, and code positions get columns. */
export function layout(program: Program, run: Run): Scene {
  const { blocks } = compile(program);
  const goroutines = run.snapshots.at(-1)!.goroutines;
  const kinds = new Map<string, Thing["kind"]>();
  const roles = new Map<string, Thing["role"]>();
  const use = new Map<string, { sends: Set<number>; receives: Set<number>; other: Set<number> }>();
  const touch = (name: string, kind: Thing["kind"], g: number, how: "sends" | "receives" | "other") => {
    kinds.set(name, kind);
    if (!use.has(name)) use.set(name, { sends: new Set(), receives: new Set(), other: new Set() });
    use.get(name)![how].add(g);
  };

  /** Everything a goroutine started from this block uses, and whatever it starts in turn. */
  const usedIn = (block: number, seen = new Set<number>()): Set<string> => {
    if (seen.has(block)) return new Set();
    seen.add(block);
    return new Set(blocks[block].code.flatMap((i) => [
      ..."ch" in i ? [i.ch] : [], ..."mu" in i ? [i.mu] : [], ..."mem" in i ? [i.mem] : [],
      ...i.do === "select" ? i.cases.map((c) => ("send" in c ? c.send : c.recv)) : [],
      ...i.do === "go" ? usedIn(i.block, seen) : [],
    ]));
  };

  /** Selects sit between the channels they wait on. */
  const between = new Map<string, string[]>();
  const stopsOf = (g: number): Stop[] => {
    const { code, end } = blocks[goroutines[g].block];
    const out: Stop[] = [];
    let free = 0;
    /** A place of its own on this lane. The same kind of step twice in a row shares one. */
    const alone = (at: Label, text: string) => {
      const last = out.at(-1);
      out.push({ node: last?.node.startsWith(`${g}/`) && last.text === text ? last.node : `${g}/${free++}`, at, text });
    };
    let pc = 0;
    /** Next to the thing itself. If a goroutine started later uses it too, it has to sit further right, so this step gets its own place. */
    const dock = (name: string, at: Label, text: string) => {
      const later = code.slice(pc + 1).some((i) => i.do === "go" && usedIn(i.block).has(name.replace(/:[rw]$/, "")));
      if (later) alone(at, text); else out.push({ node: name, at, text });
    };
    const sent = new Map<string, boolean>();
    /** A goroutine that sends and later receives on one channel gets a second position for it, so the two can be told apart. */
    const comm = (i: { send: string } | { recv: string }, at: Label, choice = false) => {
      const name = "send" in i ? i.send : own(i.recv, { id: g });
      const sends = "send" in i;
      touch(name, "chan", g, sends ? "sends" : "receives");
      const text = sends ? `${name} <-` : `<-${name.includes("@") ? "time.After" : name}`;
      if (!choice && sent.has(name) && sent.get(name) !== sends) return alone(at, text);
      sent.set(name, sends);
      dock(name, at, text);
    };
    const visit = (i: Instr) => {
      switch (i.do) {
        case "make": case "nil": alone(i.at, "make"); break;
        case "ctx": roles.set(i.ch, "ctx"); alone(i.at, i.ms === undefined ? "WithCancel" : "WithTimeout"); break;
        case "go": alone(i.at, "go"); break;
        case "send": comm({ send: i.ch }, i.at); break;
        case "recv": comm({ recv: i.ch }, i.at); break;
        case "range": touch(i.ch, "chan", g, "receives"); dock(i.ch, i.at, `range ${i.ch}`); break;
        case "close": touch(i.ch, "chan", g, "sends"); dock(i.ch, i.at, "close"); break;
        case "cancel": touch(i.ch, "chan", g, "sends"); dock(i.ch, i.at, "cancel"); break;
        case "select": {
          // `ctx.Err()` looks at a channel without waiting there, so it gets a place of its own.
          if (i.text) { i.cases.forEach((c) => "recv" in c && touch(c.recv, "chan", g, "receives")); alone(i.at, i.text); break; }
          const names = [...new Set(i.cases.map((c) => ("send" in c ? c.send : own(c.recv, { id: g }))))];
          const node = names.length === 1 ? names[0] : `${g}/select${free++}`;
          if (names.length > 1) between.set(node, names);
          out.push({ node, at: i.at, text: "select" });
          break;
        }
        case "lock": touch(i.mu, "mutex", g, "other"); dock(i.mu, i.at, "Lock"); break;
        case "unlock": alone(i.at, "Unlock"); break;
        case "wg.wait": touch(i.wg, "wg", g, "receives"); dock(i.wg, i.at, "Wait"); break;
        case "wg.add": touch(i.wg, "wg", g, "other"); alone(i.at, "Add"); break;
        case "wg.done": touch(i.wg, "wg", g, "sends"); alone(i.at, "Done"); break;
        case "read": touch(i.mem, "mem", g, "receives"); dock(`${i.mem}:r`, i.at, "read"); break;
        case "write": touch(i.mem, "mem", g, "sends"); dock(`${i.mem}:w`, i.at, "write"); break;
        case "print": alone(i.at, i.text ?? "Println"); break;
        case "err": touch(i.ch, "chan", g, "receives"); if (run.snapshots.some(({ event: e, goroutines: all }) => e.type === "err" && e.g === g && all[g].at === i.at)) alone(i.at, "ctx.Err()"); break;
        case "len": touch(i.ch, "chan", g, "other"); alone(i.at, "len"); break;
        case "sleep": alone(i.at, "Sleep"); break;
        case "let": alone(i.at, `${i.name} =`); break;
      }
    };
    if (g === 0 && program.start) out.push({ node: "start", at: program.start, text: "" });
    code.forEach((i, n) => {
      pc = n;
      if (i.do === "after") { const ch = own(i.ch, { id: g }); touch(ch, "chan", g, "receives"); roles.set(ch, "timer"); }
      if (isSilent(i)) return;
      visit(i);
      if (i.do === "select") {
        i.cases.forEach((c) => (i.text ? out.push({ node: out.at(-1)!.node, at: c.at, text: i.text }) : comm(c, c.at, true)));
        if (i.default) { if (i.text) out.push({ node: out.at(-1)!.node, at: i.default.at, text: i.text }); else alone(i.default.at, "default"); }
      }
    });
    if (end) alone(end, g ? "return" : "exit");
    return out;
  };
  const stops = goroutines.map((_, g) => stopsOf(g));
  for (const g of goroutines) { const { wg } = blocks[g.block]; if (wg) touch(wg, "wg", g.id, "sends"); }

  // Columns. Each pair of neighboring stops on a lane has to be some distance apart, left to right.
  const after = new Map<string, Map<string, number>>();
  const reaches = (from: string, to: string): boolean => from === to || [...(after.get(from)?.keys() ?? [])].some((n) => reaches(n, to));
  const apart = (a: string, b: string, px: number) => {
    if (a === b || reaches(b, a)) return;
    if (!after.has(a)) after.set(a, new Map());
    after.get(a)!.set(b, Math.max(px, after.get(a)!.get(b) ?? 0));
  };
  const goOf = (g: number) => {
    const spawn = run.snapshots.find((s) => s.event.type === "spawn" && s.event.child === g)!;
    return spawn.goroutines[goroutines[g].parent!].at!;
  };
  const real = (node: string, last: boolean) => { const c = between.get(node); return c ? c.at(last ? -1 : 0)! : node; };
  for (const c of between.values()) c.slice(1).forEach((n, i) => apart(c[i], n, 118));
  stops.forEach((list, g) => {
    if (g) {
      const parent = stops[goroutines[g].parent!].find((s) => s.at === goOf(g))!;
      if (list.length) apart(parent.node, real(list[0].node, false), 84);
    }
    list.forEach((s, i) => {
      const next = list[i + 1];
      if (!next || next.node === s.node) return;
      const docks = kinds.has(s.node) && kinds.has(next.node) ? 100 : 0;
      apart(real(s.node, true), real(next.node, false), Math.max(docks, 62, ((s.text.length + next.text.length) / 2) * CHAR + 16));
    });
  });
  // Rows. Keep goroutines that share something next to each other.
  const users = (name: string) => { const u = use.get(name)!; return [...new Set([...u.sends, ...u.receives, ...u.other])]; };
  const order = arrange(goroutines.length, [...kinds].filter(([, k]) => k !== "wg").map(([n]) => users(n)));
  const row = (g: number) => order.indexOf(g);
  const gapOf = (name: string) => {
    const rows = users(name).map(row).sort((a, b) => a - b);
    const kind = kinds.get(name);
    // A lock or variable sits in the middle of its users, anything else right below the first one.
    // Something only one goroutine uses goes right above it.
    const gap = rows.length === 1 && rows[0] ? rows[0] - 1 : kind === "mem" || kind === "mutex" ? rows[Math.floor((rows.length - 1) / 2)] : rows[0];
    return Math.min(gap, Math.max(0, goroutines.length - 2));
  };

  const nodes = [...new Set([...stops.flatMap((l) => l.map((s) => s.node)), ...kinds.keys()].filter((n) => !between.has(n) && kinds.get(n) !== "mem" && n))];
  const px = new Map<string, number>();
  const solve = () => {
    for (const n of nodes) px.set(n, 0);
    for (let round = 0; round < nodes.length; round++) for (const [a, next] of after) for (const [b, d] of next) px.set(b, Math.max(px.get(b)!, px.get(a)! + d));
  };
  /** Where a thing is drawn. A variable goes between its reads and writes, unless something else is already there. */
  const homes = (name: string): string[] => {
    if (kinds.get(name) !== "mem") return [name];
    const [r, w] = [`${name}:r`, `${name}:w`].map((n) => (px.has(n) ? n : undefined));
    if (!r || !w) return [r ?? w!].filter(Boolean);
    const [from, to] = [px.get(r)!, px.get(w)!].sort((a, b) => a - b);
    const taken = [...kinds.keys()].some((o) => o !== name && px.has(o) && gapOf(o) === gapOf(name) && px.get(o)! > from && px.get(o)! < to);
    return taken ? [w] : [r, w];
  };
  /** Room for a thing, its label and a little air before the next one. */
  const roomFor = (name: string) => 72 + Math.max(name.includes("@") ? 100 : name.length * 9.8, 78);
  solve();
  for (let round = 0, moved = true; moved && round < 8; round++) {
    moved = false;
    const middle = (n: string) => { const h = homes(n); return h.reduce((s, x) => s + px.get(x)!, 0) / h.length; };
    for (let gap = 0; gap < goroutines.length; gap++) {
      const row = [...kinds.keys()].filter((n) => n && homes(n).length && gapOf(n) === gap).sort((a, b) => middle(a) - middle(b));
      row.slice(1).forEach((b, i) => {
        const a = row[i];
        const [last, first] = [homes(a).at(-1)!, homes(b)[0]];
        if (middle(b) - middle(a) >= roomFor(a) || reaches(first, last)) return;
        apart(last, first, Math.max(roomFor(a), px.get(first)! - px.get(last)! + 1));
        moved = true;
      });
    }
    if (moved) solve();
  }
  const far = Math.max(...px.values(), 1);
  const at = (node: string): number => {
    const c = between.get(node);
    if (c) return (at(c[0]) + at(c.at(-1)!)) / 2;
    return FROM + (TO - FROM) * (px.get(node)! / far);
  };

  const lanes: Lane[] = goroutines.map((g, i) => ({
    goroutine: g.name,
    color: i % 6,
    row: row(i),
    from: i ? { goroutine: goroutines[g.parent!].name, at: goOf(i) } : undefined,
    stations: stops[i].map((s) => ({ at: s.at, x: at(s.node), text: s.text || undefined })),
    unlabeled: goroutines.some((o) => o.id !== i && o.block === g.block && row(o.id) > row(i)),
  }));
  const mean = (all: Set<number>) => [...all].reduce((a, g) => a + row(g), 0) / all.size;
  const things: Thing[] = [...kinds].filter(([name]) => name !== "").map(([name, kind]) => {
    const { sends, receives } = use.get(name)!;
    const xs = homes(name).map(at);
    return {
      kind, name, role: roles.get(name), x: xs.reduce((a, b) => a + b, 0) / xs.length,
      gap: gapOf(name),
      flow: sends.size && receives.size && mean(receives) > mean(sends) ? "down" : "up",
    };
  });
  return { lanes, things };
}

/** Finds the row order with the shortest reach between goroutines that share something. Main stays on top. */
function arrange(n: number, groups: number[][]): number[] {
  const start = Array.from({ length: n }, (_, i) => i);
  if (n < 4 && n !== 3 || n > 7) return start;
  let best = start;
  let least = Infinity;
  const cost = (order: number[]) => {
    const span = groups.reduce((sum, g) => { const r = g.map((x) => order.indexOf(x)); return sum + Math.max(...r) - Math.min(...r); }, 0);
    // On a tie, keep the order they were started in.
    const swaps = order.reduce((sum, a, i) => sum + order.slice(i + 1).filter((b) => b < a).length, 0);
    return span + swaps * 0.01;
  };
  const permute = (head: number[], rest: number[]) => {
    if (!rest.length) { const c = cost(head); if (c < least) { least = c; best = head; } return; }
    rest.forEach((x, i) => permute([...head, x], rest.filter((_, k) => k !== i)));
  };
  permute([0], start.slice(1));
  return best;
}

/** Height of one buffer slot. Large buffers get smaller slots. */
export const pitch = (cap: number) => (cap <= 1 ? 36 : cap === 2 ? 30 : cap === 3 ? 28 : Math.max(20, 104 / cap));
const halfOf = (t: Thing, cap: number) => (t.kind === "chan" ? (cap ? 5 + (cap * pitch(cap)) / 2 : 6) : t.kind === "wg" ? 17 : 20);

export interface Geometry {
  height: number;
  rows: number[];
  /** Center and half height of each thing, by name. */
  y: (t: Thing) => number;
  half: (t: Thing) => number;
}

/** Turns rows and gaps into pixels. `tight` is for phones and short windows. */
export function geometry(scene: Scene, caps: Record<string, number>, tight: boolean): Geometry {
  const count = Math.max(...scene.lanes.map((l) => l.row), scene.empty ? 1 : 0, ...scene.things.map((t) => (scene.lanes.length === 1 ? t.gap + 1 : 0))) + 1;
  const half = (t: Thing) => halfOf(t, caps[t.name] ?? 0);
  // Many goroutines move closer together, so the controls stay on the screen.
  const dense = count >= 4;
  const rows = [tight || dense ? 84 : 100];
  const roomy = count <= 2;
  for (let r = 0; r < count - 1; r++) {
    const here = scene.things.filter((t) => t.gap === r);
    const below = scene.lanes.find((l) => l.row === r);
    const labels = r > 0 && below && !below.unlabeled;
    const gap = dense
      ? here.length ? Math.max(122, ...here.map((t) => 2 * half(t) + 82)) : labels ? 96 : 58
      : here.length
      ? Math.max(tight ? (roomy ? 144 : 126) : roomy ? 162 : 142, ...here.map((t) => 2 * half(t) + (tight ? 92 : 100)))
      : labels ? (tight ? 92 : 100) : tight ? 72 : 78;
    rows.push(rows[r] + gap);
  }
  const y = (t: Thing) => (rows[t.gap] + rows[t.gap + 1]) / 2;
  // With one goroutine there is no lower lane, so the scene ends below the last thing.
  const alone = scene.lanes.length === 1 && !scene.empty && scene.things.length;
  const height = alone ? Math.max(...scene.things.map((t) => y(t) + half(t))) + 44 : rows.at(-1)! + (tight || dense ? 72 : 78);
  return { height, rows, y, half };
}
