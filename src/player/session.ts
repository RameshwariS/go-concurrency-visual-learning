import type { Params, Question, Scenario, Scene } from "@/scenarios/types";
import { explore, findCycle, run as simulate, sourceOf, waitGraph, type Program, type Run, type Source, type WaitEdge } from "@/sim";
import { geometry, layout } from "./layout";
import { narrate } from "./narrate";

/** Everything a player needs to show one program under one ordering. */
export interface Session {
  params: Params;
  runKey: string;
  runs: { key: string; label: string }[];
  program: Program;
  source: Source;
  run: Run;
  scene: Scene;
  says: string[];
  question?: Question;
  /** Index of the last step shown before the question is answered. */
  gate: number;
  cycle: WaitEdge[] | null;
  /** For a deadlock, what each stuck goroutine waits on and who could have freed it. */
  waits: WaitEdge[];
  /** True when the program uses the clock. */
  timed: boolean;
}

const cache = new Map<string, Session>();

export const defaults = (s: Scenario): Params => Object.fromEntries(s.controls.map((c) => [c.id, c.start ?? c.options[0].value]));

/** Every combination of settings, so code for all of them can be highlighted ahead of time. */
export const combinations = (s: Scenario): Params[] =>
  s.controls.reduce<Params[]>((all, c) => all.flatMap((p) => c.options.map((o) => ({ ...p, [c.id]: o.value }))), [{}]);

export const paramKey = (p: Params) => Object.entries(p).map(([k, v]) => `${k}=${v}`).join("&");

export const usesTime = (run: Run) => run.snapshots.some((x) => x.now > 0 || x.timers.length > 0);

/** Two stage heights and the number of timeline rows. */
export interface Size { wide: number; tight: number; rows: number }

/** Sizes that fit every setting and run, so switching never moves the page. */
export function heights(sessions: Session[]): Size {
  const size = (tight: boolean) => Math.max(...sessions.map((x) => geometry(x.scene, Object.fromEntries(Object.values(x.run.snapshots.at(-1)!.channels).map((c) => [c.name, c.cap])), tight).height));
  return { wide: size(false), tight: size(true), rows: Math.max(2, ...sessions.map((x) => x.scene.lanes.length)) };
}

/** Folds "both sides are there" into "the value crosses", which halves the steps of every handoff. */
export function withoutMeets(run: Run): Run {
  const kept = run.snapshots.filter((x) => x.event.type !== "meet");
  const at = (step: number) => kept.filter((x) => x.index < step).length;
  return { ...run, choices: run.choices.map((c) => ({ ...c, step: at(c.step) })), snapshots: kept.map((x, index) => ({ ...x, index })) };
}

/** Every session a scenario can show. */
export const everySession = (s: Scenario) => combinations(s).flatMap((p) => loadSession(s, p).runs.map((r) => loadSession(s, p, r.key)));

/** Who waits on whom at the end of a run that got stuck. */
export function stuck(program: Program, run: Run) {
  const waits = run.outcome.kind === "deadlock" ? waitGraph(program, run.snapshots.at(-1)!) : [];
  return { waits, cycle: waits.length ? findCycle(waits) : null };
}

function pick(s: Scenario, params: Params, program: Program, wanted?: string) {
  if (s.runs && !s.runs.key) {
    const runs = s.runs.options.filter((o) => o.when?.(params) ?? true);
    const { key, plan, pickCase } = runs.find((r) => r.key === wanted) ?? runs[0];
    return { runs, runKey: key, run: simulate(program, { plan, pickCase }) };
  }
  if (!s.runs && s.plan) return { runs: [{ key: "", label: "" }], runKey: "", run: simulate(program, { plan: s.plan }) };
  const { variants } = explore(program, s.runs ? { key: s.runs.key } : {});
  const runs = s.runs ? s.runs.options.filter((o) => variants.some((v) => v.key === o.key)) : variants.map((v) => ({ key: v.key, label: "" }));
  if (s.runs && variants.length !== runs.length) throw new Error(`${s.id}: some runs have no label`);
  const runKey = runs.find((r) => r.key === wanted)?.key ?? runs[0].key;
  return { runs, runKey, run: variants.find((v) => v.key === runKey)!.run };
}

export function loadSession(s: Scenario, params: Params, wanted?: string): Session {
  const id = `${s.id}?${paramKey(params)}#${wanted ?? ""}`;
  const hit = cache.get(id);
  if (hit) return hit;

  const program = s.build(params);
  const { runs, runKey, run: full } = pick(s, params, program, wanted);
  const run = s.meets ? full : withoutMeets(full);
  const names = run.snapshots.at(-1)!.goroutines.map((g) => g.name);
  const says = run.snapshots.map((snap) => {
    const telling = { event: snap.event, snap, params, name: (g: number) => names[g], who: "g" in snap.event ? snap.goroutines[snap.event.g] : undefined };
    return s.say?.(telling) ?? narrate(telling);
  });
  const question = s.question?.(params, runKey);
  const gate = question ? run.snapshots.findIndex((x) => (typeof question.after === "string" ? x.event.type === question.after : question.after(x.event, x))) : -1;
  if (question && gate < 0) throw new Error(`${s.id} (${id}): the question never comes up`);

  const session: Session = {
    params, runKey, runs, program, source: sourceOf(program), run,
    scene: s.scene?.(params) ?? { ...layout(program, run), ...s.notes?.(params) }, says, question, gate, ...stuck(program, run), timed: usesTime(run),
  };
  cache.set(id, session);
  return session;
}
