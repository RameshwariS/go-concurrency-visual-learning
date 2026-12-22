import type { Label, Race, Snapshot } from "./types";

/** For each goroutine, how much of its history the owner knows has finished. Goroutines it never heard of are missing. */
type Clock = (number | undefined)[];
interface Access { g: number; time: number; at: Label | null }

const join = (a: Clock, b: Clock = []) => b.forEach((t, i) => { a[i] = Math.max(a[i] ?? 0, t ?? 0); });

/**
 * Finds data races the way `go run -race` does. Two accesses race when at least one
 * writes and no go statement, channel, lock or WaitGroup puts them in order.
 */
export function markRaces(snapshots: Snapshot[]) {
  const clocks: Clock[] = [[1]];
  const closed: Record<string, Clock> = {};
  const locks: Record<string, Clock> = {};
  const groups: Record<string, Clock> = {};
  const slots: Record<string, { at: Clock[]; puts: number; takes: number }> = {};
  const memory: Record<string, { write?: Access; reads: Access[] }> = {};

  const next = (g: number) => { clocks[g][g] = (clocks[g][g] ?? 0) + 1; };
  /** Everything in `from` happened before what `g` does next. */
  const learn = (g: number, from?: Clock) => join(clocks[g], from);
  const known = (g: number, a: Access) => (clocks[g][a.g] ?? 0) >= a.time;
  /** A send and the receive that empties or refills the same slot are ordered both ways. */
  const slot = (g: number, ch: string, cap: number, side: "puts" | "takes") => {
    const s = (slots[ch] ??= { at: [], puts: 0, takes: 0 });
    const i = s[side]++ % cap;
    learn(g, s.at[i]);
    s.at[i] = [...clocks[g]];
    next(g);
  };

  for (const { event: e, goroutines, channels } of snapshots) {
    switch (e.type) {
      case "spawn":
        clocks[e.child] = [...clocks[e.g]];
        clocks[e.child][e.child] = 1;
        next(e.g);
        break;
      case "pass": {
        const { cap } = channels[e.ch];
        if (cap) { slot(e.from, e.ch, cap, "puts"); slot(e.to, e.ch, cap, "takes"); break; }
        learn(e.to, clocks[e.from]);
        learn(e.from, clocks[e.to]);
        next(e.from);
        next(e.to);
        break;
      }
      case "put": slot(e.g, e.ch, channels[e.ch].cap, "puts"); break;
      case "take": if (e.token.by >= 0) slot(e.g, e.ch, channels[e.ch].cap, "takes"); break;
      case "close": case "cancel":
        if (!("again" in e && e.again)) closed[e.ch] = [...clocks[e.g]];
        next(e.g);
        break;
      case "zero": learn(e.g, closed[e.ch]); break;
      case "lock": learn(e.g, locks[e.mu]); break;
      case "unlock": locks[e.mu] = [...clocks[e.g]]; next(e.g); break;
      case "wg.done":
        join((groups[e.wg] ??= []), clocks[e.g]);
        next(e.g);
        for (const g of e.woke) learn(g, groups[e.wg]);
        break;
      case "wg.pass": learn(e.g, groups[e.wg]); break;
      case "read": case "write": {
        const cell = (memory[e.mem] ??= { reads: [] });
        const write = e.type === "write";
        const clash = (a: Access, write: boolean): Race | undefined => (a.g !== e.g && !known(e.g, a) ? { g: a.g, at: a.at, write } : undefined);
        const race = (cell.write && clash(cell.write, true)) ?? (write ? cell.reads.map((r) => clash(r, false)).find(Boolean) : undefined);
        if (race) e.race = race;
        const mine: Access = { g: e.g, time: clocks[e.g][e.g] ?? 0, at: goroutines[e.g].at };
        if (write) { cell.write = mine; cell.reads = []; }
        else cell.reads = [...cell.reads.filter((r) => r.g !== e.g), mine];
      }
    }
  }
}
