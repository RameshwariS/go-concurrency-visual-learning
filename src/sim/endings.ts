import { boot, deadlock, fork, moves, run, step, tick, type Machine } from "./engine";
import type { Outcome, Program, Run } from "./types";
import { Unfit } from "./unfit";

/** `latest` is the simulated time of the slowest run that ends this way. */
export interface Ending { key: string; output: string[]; outcome: Outcome; picks: number[]; latest: number }
export interface Endings {
  endings: Ending[];
  /** False when the search stopped early, so there may be more. */
  complete: boolean;
}

/** Two machines with the same fingerprint can only go on to do the same things. */
function fingerprint({ world: w, current }: Machine) {
  return JSON.stringify([
    current, w.now, w.output, w.timers,
    w.goroutines.map((g) => [g.status, g.pc, g.loops, g.vars, g.wait?.kind, g.hand?.value, g.doomed]),
    Object.values(w.channels).map((c) => [c.name, c.state, c.cause, c.buffer.map((t) => t.value), c.senders, c.receivers]),
    Object.values(w.waitGroups).map((g) => [g.count, g.waiters]),
    Object.values(w.mutexes).map((m) => [m.holder, m.waiters]),
    Object.values(w.memory).map((c) => c.value),
  ]);
}

/** Stack traces list goroutines in no fixed order, so sort them before comparing. */
export const endingKey = (output: string[], o: Outcome) =>
  JSON.stringify([output, o.kind, "message" in o ? o.message : "", o.kind === "deadlock" ? o.trace.split("\n").map((l) => l.replace(/^goroutine \d+ /, "")).sort() : []]);

/**
 * Finds every way a program can end. Unlike `explore` it visits each state once, not each
 * ordering, so it copes with larger programs. The run it keeps for each ending is one that
 * finishes the most goroutines, then one that jumps around least.
 */
export function endings(program: Program, { limit = 20_000 } = {}): Endings {
  type Node = { m: Machine; picks: Link };
  type Link = { pick: number; before: Link } | null;
  const list = (l: Link) => { const out: number[] = []; for (; l; l = l.before) out.push(l.pick); return out.reverse(); };

  const found = new Map<string, Ending & { cost: number }>();
  const seen = new Set<string>();
  const quiet = () => {};
  let today: Node[] = [{ m: boot(program), picks: null }];
  let visits = 0;
  let complete = true;
  // Each round holds the states reached with one more change of goroutine than the last.
  for (let switches = 0; today.length; switches++) {
    const tomorrow: Node[] = [];
    while (today.length) try {
      const { m, picks } = today.pop()!;
      for (;;) {
        if (m.outcome || moves(m).length) break;
        if (!tick(m, quiet)) deadlock(m, quiet);
      }
      if (m.outcome) {
        const key = endingKey(m.world.output, m.outcome);
        const cost = m.world.goroutines.filter((g) => g.status === "stopped").length * 100 + switches;
        const old = found.get(key);
        const latest = Math.max(m.world.now, old?.latest ?? 0);
        if (!old || cost < old.cost) found.set(key, { key, output: m.world.output, outcome: m.outcome, picks: list(picks), cost, latest });
        else old.latest = latest;
        continue;
      }
      const print = fingerprint(m);
      if (seen.has(print)) continue;
      seen.add(print);
      if (++visits > limit) return { endings: [...found.values()], complete: false };
      const open = moves(m);
      const several = new Set(open.map((o) => o.g)).size > 1;
      const couldStay = open.some((o) => o.g === m.current);
      for (const move of open) {
        const after = open.length === 1 ? m : fork(m);
        let link = picks;
        if (several) link = { pick: move.g, before: link };
        if (move.case !== undefined) link = { pick: move.case, before: link };
        const moved = couldStay && move.g !== m.current;
        step(after, move, quiet);
        (moved ? tomorrow : today).push({ m: after, picks: link });
      }
    } catch (e) {
      // One order that can't be followed doesn't spoil the others.
      if (!(e instanceof Unfit)) throw e;
      complete = false;
    }
    today = tomorrow;
  }
  return { endings: [...found.values()], complete };
}

const racy = (r: Run) => r.snapshots.some((s) => (s.event.type === "read" || s.event.type === "write") && s.event.race);

/** Looks for an ordering with a data race, by trying a fixed set of shuffled schedules. */
export function findRace(program: Program, tries = 60): Run | null {
  if (!Object.keys(program.mem ?? {}).length) return null;
  let seed = 7;
  const roll = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let i = 0; i < tries; i++) {
    try {
      const r = run(program, i ? { plan: (ready) => ready[roll(ready.length)], pickCase: (c) => c[roll(c.length)] } : {});
      if (racy(r)) return r;
    } catch (e) { if (!(e instanceof Unfit)) throw e; }
  }
  return null;
}
