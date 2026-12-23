import type { Thing } from "@/scenarios/types";
import type { Goroutine, SimEvent, Snapshot } from "@/sim";
import { waitingFor } from "./narrate";
import type { Session } from "./session";

/** A stretch of steps in which something shared stays the same. */
interface Span {
  from: number;
  /** The last step of the stretch. */
  to: number;
  /** Written inside, when it fits. */
  text: string;
  /** The same in words, for the column beside the names. */
  now: string;
  /** Nothing to see: an empty buffer, a free lock or a counter at zero. */
  rest?: boolean;
  /** How full a buffer is, from 0 to 1. */
  level?: number;
  /** The goroutine that holds a lock. */
  color?: number;
  closed?: boolean;
  /** This write replaced an update that somebody else had just made. */
  lost?: boolean;
}
export interface Signal { name: string; kind: Thing["kind"]; spans: Span[] }

/** What happened to everything the goroutines share, step by step. The timeline shows it below them. */
export function signals({ scene, run }: Pick<Session, "scene" | "run">): Signal[] {
  const { snapshots } = run;
  const colorOf = (name: string) => scene.lanes.find((l) => l.goroutine === name)!.color;
  const read = (t: Thing, snap: Snapshot): Omit<Span, "from" | "to"> | undefined => {
    if (t.kind === "mutex") {
      const holder = snap.mutexes[t.name]?.holder ?? null;
      if (holder === null) return { text: "", now: "free", rest: true };
      const { name } = snap.goroutines[holder];
      return { text: name, now: `held by ${name}`, color: colorOf(name) };
    }
    if (t.kind === "wg") {
      const count = snap.waitGroups[t.name]?.count ?? 0;
      return { text: String(count), now: `${count} left`, rest: !count };
    }
    if (t.kind === "mem") {
      const value = snap.memory[t.name]?.value;
      if (value === undefined) return undefined;
      const e = snap.event;
      return { text: String(value), now: String(value), lost: (e.type === "write" && e.mem === t.name && e.old === e.token.value) || undefined };
    }
    const ch = snap.channels[t.name];
    if (!ch || ch.state === "nil") return undefined;
    const count = ch.buffer.length;
    const closed = ch.state === "closed" || undefined;
    return { text: closed && !count ? "closed" : String(count), now: closed ? (count ? `closed, ${count} left` : "closed") : ch.cap ? `${count} of ${ch.cap}` : "open", rest: !count && !closed, level: ch.cap ? count / ch.cap : 0, closed };
  };
  // A channel that stores nothing and never closes has nothing to record. The links between the goroutines already show it.
  const worth = (t: Thing) => t.role !== "timer" && (t.kind !== "chan" || snapshots.some((s) => s.channels[t.name]?.cap || s.channels[t.name]?.state === "closed"));
  return scene.things.filter(worth).map((t) => {
    const spans: Span[] = [];
    snapshots.forEach((snap, i) => {
      const here = read(t, snap);
      if (!here) return;
      const last = spans.at(-1);
      // Writing the same value again is still a new write.
      const written = snap.event.type === "write" && snap.event.mem === t.name;
      if (last && last.to === i - 1 && last.now === here.now && !written) last.to = i;
      else spans.push({ ...here, from: i, to: i });
    });
    return { name: t.name.replace(/ \d+$/, ""), kind: t.kind, spans };
  });
}

/** The goroutines a step is about. */
export const actors = (e: SimEvent): number[] => (e.type === "pass" || e.type === "meet" ? [e.from, e.to] : e.type === "tick" ? e.woke : "g" in e ? [e.g] : []);

/** What a goroutine is doing, in a few words. */
export function stateOf(g: Goroutine | undefined, snap: Snapshot): string {
  if (!g) return "not started";
  if (g.wait) return waitingFor(g.wait, snap.channels[g.wait.on[0]]?.cap);
  if (g.status === "done") return "finished";
  if (g.status === "stopped" || g.status === "panicked") return g.status;
  return actors(snap.event).includes(g.id) ? "running" : "can run";
}

/** Where each value left one goroutine and reached another. With a buffer these are different steps. */
export function links({ run, scene }: Pick<Session, "run" | "scene">) {
  const row = (g: number) => scene.lanes.find((l) => l.goroutine === run.snapshots.at(-1)!.goroutines[g].name)!.row;
  const put = new Map<number, { i: number; g: number }>();
  const out: { from: number; to: number; rows: [number, number] }[] = [];
  run.snapshots.forEach(({ event: e }, i) => {
    if (e.type === "pass") out.push({ from: i, to: i, rows: [row(e.from), row(e.to)] });
    if (e.type === "put") put.set(e.token.id, { i, g: e.g });
    if (e.type === "take" && put.has(e.token.id)) { const p = put.get(e.token.id)!; out.push({ from: p.i, to: i, rows: [row(p.g), row(e.g)] }); }
  });
  return out;
}
