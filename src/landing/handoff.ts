export type Who = "main" | "worker";

/** The line of `carrotProgram` that each gopher stands for. */
export const LINE: Record<Who, string> = { main: "v := <-ch", worker: 'ch <- "carrot"' };

/** One round: who was sent to the channel so far, and what has happened since. */
export interface Round {
  /** Without the worker, nobody will ever bring a carrot. */
  alone: boolean;
  order: Who[];
  /** 0: nobody is at the channel. 1: the first one is. 2: both are, and the carrot changes hands. 3: it's over. */
  beat: 0 | 1 | 2 | 3;
}
export type State = "ready" | "running" | "waiting" | "handing" | "finished" | "stuck";

export function stateOf({ alone, order, beat }: Round, who: Who): State {
  const at = order.indexOf(who);
  if (at < 0) return "ready";
  if (beat === 3) return alone ? "stuck" : "finished";
  if (beat === 2) return "handing";
  return at < beat ? "waiting" : "running";
}

/** How long until the next beat, in milliseconds, or nothing while it's the visitor's turn. */
export const pace = { walk: 900, pass: 700, nap: 2000 };
export function next({ alone, order, beat }: Round): { beat: Round["beat"]; after: number } | undefined {
  if (beat === 3) return;
  if (beat === 2) return { beat: 3, after: pace.pass };
  if (alone && beat === 1) return { beat: 3, after: pace.nap };
  return order.length > beat ? { beat: beat === 0 ? 1 : 2, after: pace.walk } : undefined;
}

/** What to try once a round is over: the other order, then no worker at all, then from the beginning. */
export function after({ alone, order }: Round, seen: Who[]): { label: string; alone: boolean; first?: Who } {
  if (alone) return { label: "Start over", alone: false };
  const other: Who = order[0] === "main" ? "worker" : "main";
  return seen.includes(other) ? { label: "Now without the worker", alone: true } : { label: "Try the other order", alone: false, first: other };
}

const HANDED = "Both are there, so the carrot changes hands.";
export function say({ alone, order, beat }: Round, /** Who should go first this time, when that was the idea. */ first?: Who): string {
  if (alone) return beat === 3 ? "Every goroutine is asleep, so Go stops the program. That’s a deadlock." : beat === 1 ? "`main` waits for a carrot again, but this time nobody will ever bring one." : order.length ? "`main` runs to the channel." : "The worker is gone. What will happen to `main`?";
  if (!order.length) return first ? `Same program, other order. Let ${first === "main" ? "`main`" : "the worker"} go first this time.` : "The worker has a carrot for `main`. Who should run first?";
  if (beat >= 2) return order[0] === "main" ? `${HANDED} \`main\` was early, so \`main\` had to wait.` : `${HANDED} The worker was early, so the worker had to wait.`;
  if (beat === 1) return order[0] === "main" ? "Nobody is there with a carrot, so `main` waits. It sleeps until somebody comes." : "Nobody is there to take the carrot, so the worker waits. It sleeps until somebody comes.";
  return order[0] === "main" ? "`main` runs to the channel to get the carrot." : "The worker runs to the channel with the carrot.";
}

/** Everything `say` can answer, to keep room for the longest. */
export const everything = [
  say({ alone: false, order: [], beat: 0 }, "worker"),
  ...(["main", "worker"] as const).flatMap((who) => ([1, 2] as const).map((beat) => say({ alone: false, order: [who], beat }))),
  ...([1, 3] as const).map((beat) => say({ alone: true, order: ["main"], beat })),
];
export const ERROR = "fatal error: all goroutines are asleep - deadlock!";
