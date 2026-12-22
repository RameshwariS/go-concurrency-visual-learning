import type { Telling } from "@/scenarios/types";
import { endingKey, endings, findRace, go, GoError, run as simulate, Unfit, type Fix, type Ending, type GoProgram, type Run } from "@/sim";
import { layout } from "@/player/layout";
import { narrate } from "@/player/narrate";
import { stuck, usesTime, withoutMeets, type Session, whysOf } from "@/player/session";
import { compile } from "@/sim/compile";
import { picksOf } from "./link";

export const MAX_GOROUTINES = 6;
export const MAX_BUFFER = 8;
export const MAX_STEPS = 200;

export interface Problem { message: string; line?: number; fix?: Fix }
const UNUSUAL = "This program is too unusual for the simulator. Try a simpler one.";

let version = 0;

/** Reads Go source. Line numbers match the text exactly, including blank lines at the top. */
export function read(text: string): GoProgram | Problem {
  const lead = /^\n*/.exec(text)![0].length;
  try {
    const program = go(text, MAX_STEPS);
    return { ...program, source: text, at: Object.fromEntries(Object.entries(program.at!).map(([label, line]) => [label, line + lead])) };
  } catch (e) {
    if (e instanceof Unfit) return { message: e.message, line: e.at === undefined ? undefined : parseInt(e.at) + lead };
    if (!(e instanceof GoError)) return { message: UNUSUAL };
    return { message: e.message, line: e.line + lead, fix: e.fix && { ...e.fix, edits: e.fix.edits.map((x) => ({ ...x, from: x.from + lead, to: x.to + lead })) } };
  }
}
export const isProblem = (x: object): x is Problem => "message" in x;

/** Runs a program with these picks. After the last pick, each goroutine keeps going for as long as it can. */
export function open(program: GoProgram, picks: number[] = []): Session | Problem {
  let full: Run;
  try { full = simulate(program, { picks }); }
  catch (e) {
    if (e instanceof Unfit) return { message: e.message, line: e.at === undefined ? undefined : program.at![e.at] };
    // A link from an older version of a program can hold picks that no longer fit.
    if (picks.length) return open(program);
    return { message: UNUSUAL };
  }
  const last = full.snapshots.at(-1)!;
  if (last.goroutines.length > MAX_GOROUTINES) return { message: `The stage has room for ${MAX_GOROUTINES} goroutines, and this program starts ${last.goroutines.length}, counting \`main\`. Start fewer of them.` };
  const wide = Object.values(last.channels).find((c) => c.cap > MAX_BUFFER);
  if (wide) return { message: `The stage has room for buffers of up to ${MAX_BUFFER} values, and \`${wide.name}\` has room for ${wide.cap}.` };

  const run = withoutMeets(full);
  const names = last.goroutines.map((g) => g.name);
  const says = run.snapshots.map((snap) => {
    if (snap.event.type === "running") return `That was ${MAX_STEPS} steps. The sandbox stops watching here, but the program would go on.`;
    const telling: Telling = { event: snap.event, snap, params: {}, name: (g) => names[g], who: "g" in snap.event ? snap.goroutines[snap.event.g] : undefined };
    return narrate(telling);
  });
  return {
    // A new number for every program and order, so the stage starts from fresh positions.
    params: { version: String(++version) }, runKey: "", runs: [], program,
    source: { code: program.source, lines: program.source.split("\n"), at: program.at! },
    run, scene: layout(program, full), says, whys: whysOf(run), gate: -1, ...stuck(program, run), timed: usesTime(run),
  };
}

/** One goroutine that could go next, or one `select` case that could be taken. */
export interface Option { value: number; label: string; color: number; picked: boolean }
export interface NextUp { kind: "goroutine" | "case"; options: Option[]; /** Position in the list of picks. */ at: number }

/** The free choices between this step and the next one. */
export function nextUp({ program, source, run, scene }: Session, index: number): NextUp[] {
  const names = run.snapshots.at(-1)!.goroutines.map((g) => g.name);
  const colorOf = (g: number) => scene.lanes.find((l) => l.goroutine === names[g])!.color;
  return run.choices.flatMap((c, at): NextUp[] => {
    if (c.step !== index + 1) return [];
    if (c.kind === "goroutine") return [{ kind: c.kind, at, options: c.options.map((g) => ({ value: g, label: names[g], color: colorOf(g), picked: g === c.picked })) }];
    const e = run.snapshots[c.step].event;
    const { blocks } = compile(program);
    for (const g of e.type === "pass" ? [e.from, e.to] : "g" in e ? [e.g] : []) {
      const { block, next } = run.snapshots[index].goroutines[g];
      const select = blocks[block].code.find((i) => i.do === "select" && i.at === next);
      if (select?.do !== "select") continue;
      /** The case as it is written, without the word `case` and the colon. */
      const text = (i: number) => source.lines[source.at[select.cases[i].at] - 1].trim().replace(/^case\s+/, "").replace(/:\s*(\/\/.*)?$/, "");
      return [{ kind: c.kind, at, options: c.options.map((i) => ({ value: i, label: text(i), color: colorOf(g), picked: i === c.picked })) }];
    }
    return [];
  });
}

export type Way = Pick<Ending, "key" | "output" | "outcome" | "picks">;
export interface Survey { ways: Way[]; complete: boolean; /** Simulated milliseconds until the slowest run is over. */ latest: number; race: { mem: string; picks: number[] } | null }

/** Tries every order Go allows, up to a limit that keeps the page responsive. Programs that never end are slower to follow, so they get less. */
export function survey(program: GoProgram): Survey {
  try { return look(program); }
  // Some other order does what the simulator can't follow. The one on the stage still works.
  catch (e) { if (e instanceof Unfit) return { ways: [], complete: false, latest: 0, race: null }; throw e; }
}
function look(program: GoProgram): Survey {
  const found = endings(program, { limit: simulate(program).outcome.kind === "running" ? 1000 : 6000 });
  const race = findRace(program);
  const hit = race?.snapshots.find((s) => (s.event.type === "read" || s.event.type === "write") && s.event.race)?.event;
  return { ways: found.endings, complete: found.complete, latest: Math.max(0, ...found.endings.map((e) => e.latest)), race: race && hit && "mem" in hit ? { mem: hit.mem, picks: picksOf(race) } : null };
}
export const wayOf = ({ run }: Session) => endingKey(run.snapshots.at(-1)!.output, run.outcome);
