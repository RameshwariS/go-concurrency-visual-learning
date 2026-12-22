import { boot, deadlock, fork, moves, run, step, tick, type Machine } from "./engine";
import type { Outcome, Program, Run, SimEvent, World } from "./types";

/** One complete ordering, without its snapshots. */
export interface Trail {
  events: SimEvent[];
  world: World;
  outcome: Outcome;
  /** How often control moved to another goroutine that was not forced to. */
  switches: number;
}

export interface Variant {
  key: string;
  run: Run;
  /** How many orderings behave this way. */
  orderings: number;
}

export interface Exploration {
  variants: Variant[];
  /** Orderings visited. If `complete` is false there are more. */
  orderings: number;
  complete: boolean;
}

export interface ExploreOptions {
  /** Orderings with the same key count as the same behavior. */
  key?: (t: Trail) => string;
  /** Which ordering represents its group. The lowest wins. */
  cost?: (t: Trail) => number;
  limit?: number;
}

/** What a user could notice: what was printed, and how it ended. */
export const observable = (t: Trail) =>
  JSON.stringify([t.world.output, t.outcome.kind, "message" in t.outcome ? t.outcome.message : ""]);

/** Prefers runs that let every goroutine finish, then runs that jump around least. */
const tidy = (t: Trail) => t.world.goroutines.filter((g) => g.status === "stopped").length * 100 + t.switches;

/**
 * Follows every ordering Go allows, then groups them by behavior.
 * Real Go picks one of these each time, and does not promise which.
 */
export function explore(program: Program, { key = observable, cost = tidy, limit = 20_000 }: ExploreOptions = {}): Exploration {
  const best = new Map<string, { picks: number[]; cost: number; orderings: number }>();
  let orderings = 0;
  let complete = true;

  function leaf(m: Machine, events: SimEvent[], picks: number[], switches: number) {
    orderings++;
    const trail: Trail = { events, world: m.world, outcome: m.outcome!, switches };
    const k = key(trail);
    const c = cost(trail);
    const seen = best.get(k);
    if (!seen) best.set(k, { picks, cost: c, orderings: 1 });
    else {
      seen.orderings++;
      if (c < seen.cost) Object.assign(seen, { picks, cost: c });
    }
  }

  function walk(m: Machine, events: SimEvent[], picks: number[], switches: number, depth: number) {
    if (orderings >= limit) { complete = false; return; }
    if (depth > 1000) throw new Error("Still running after 1000 steps");
    if (m.outcome) return leaf(m, events, picks, switches);
    const open = moves(m);
    if (!open.length) {
      const next = [...events];
      if (tick(m, (e) => next.push(e))) return walk(m, next, picks, switches, depth + 1);
      deadlock(m, (e) => next.push(e));
      return leaf(m, next, picks, switches);
    }
    const ids = new Set(open.map((o) => o.g));
    const couldStay = ids.has(m.current);
    for (const move of open) {
      const after = open.length === 1 ? m : fork(m);
      const next = [...events];
      const pick = [...picks];
      if (ids.size > 1) pick.push(move.g);
      if (move.case !== undefined) pick.push(move.case);
      const moved = move.g !== m.current && couldStay;
      step(after, move, (e) => next.push(e));
      walk(after, next, pick, switches + (moved ? 1 : 0), depth + 1);
    }
  }

  walk(boot(program), [{ type: "start", g: 0 }], [], 0, 0);
  const variants = [...best].map(([k, b]) => ({ key: k, orderings: b.orderings, run: run(program, { picks: b.picks }) }));
  return { variants, orderings, complete };
}
