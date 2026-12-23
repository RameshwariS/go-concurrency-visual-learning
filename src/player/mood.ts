import type { Mood } from "@/components/Gopher";
import type { Run, Snapshot } from "@/sim";

/** What the gopher makes of a program at one moment: stuck, waiting, something went wrong, or all is well. */
export function moodOf({ snapshots }: Pick<Run, "snapshots">, snap: Snapshot): Mood {
  const e = snap.event;
  if (e.type === "deadlock" || e.type === "panic") return "stuck";
  // Once an update is lost or two goroutines have raced, a normal ending is nothing to cheer about.
  const spoiled = snapshots.slice(0, snap.index + 1).some(({ event: w }) => (w.type === "read" || w.type === "write") && (!!w.race || (w.type === "write" && w.old === w.token.value)));
  if (spoiled || (e.type === "exit" && e.stopped.length)) return "unsure";
  if (e.type === "exit") return "happy";
  return e.type === "tick" || snap.goroutines.some((g) => g.name === "main" && g.status === "blocked") ? "waiting" : "calm";
}
