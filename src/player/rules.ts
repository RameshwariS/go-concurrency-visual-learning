import type { SimEvent } from "@/sim";

/** The rule behind a step, in plain words. A player shows each one the first time it matters. */
export const rules = {
  start: "Every Go program begins in `main`, and `main` runs in a goroutine too.",
  spawn: "`go` never waits. The new goroutine is ready to run, and Go decides when it gets its turn.",
  "spawn.wg": "`wg.Go` does two things: it adds 1 to the counter, and it starts the goroutine.",
  make: "A channel connects goroutines. One sends a value in, and another receives it.",
  "make.buffer": "The number in `make` is the size of the buffer. That many values can wait in the channel.",
  send: "Without a buffer, a send can’t finish until another goroutine receives.",
  "send.full": "A send into a full buffer has to wait until somebody takes a value out.",
  receive: "A receive can’t finish without a value, so the lines below it have to wait too.",
  "wait.select": "`select` waits for all of its cases at once. The first one that’s ready gets to run.",
  "wait.wg": "`Wait` only looks at the counter. It returns as soon as the counter is 0.",
  "wait.lock": "Only one goroutine can hold the lock. Everybody else waits at `Lock()`.",
  sleep: "Sleeping pauses this goroutine only. All the others can keep running.",
  pass: "Sending and receiving finish at the same moment. After that, both goroutines can go on.",
  put: "A buffer lets the sender leave a value behind. Nobody has to be there to take it yet.",
  take: "Values come out in the order they went in. Taking one also frees its slot.",
  zero: "A closed channel never makes a receiver wait. Once it’s empty, it answers right away.",
  close: "Closing doesn’t remove anything from the channel. It only means that nobody may send any more.",
  ctx: "A context works like a stop sign that many goroutines can see at the same time.",
  cancel: "When a channel closes, everyone waiting on it finds out at once.",
  tick: "The clock in this simulation only moves when every goroutine is waiting.",
  default: "A `select` with a `default` case never waits.",
  len: "This number can be out of date a moment later, because other goroutines keep going.",
  "wg.add": "The counter says how many tasks still have to finish.",
  "wg.done": "Each finished task takes 1 off the counter. It doesn’t need to know about the others.",
  lock: "Between `Lock()` and `Unlock()`, no other goroutine can hold this lock.",
  unlock: "Whoever is waiting at `Lock()` can now take it.",
  read: "The goroutine now has its own copy. If the variable changes later, the copy stays the same.",
  write: "A write replaces whatever was there, even if someone else has just changed it.",
  end: "A goroutine is over when its function returns. Nobody gets a message about it.",
  exit: "When `main` returns, the program is over, even if other goroutines are still busy.",
  panic: "A panic that nobody catches ends the whole program, not just one goroutine.",
  deadlock: "Go checks for this. When no goroutine can ever run again, it ends the program with an error.",
} as const;

export type Rule = keyof typeof rules;

/** Which rule a step is an example of. */
export function ruleOf(e: SimEvent, cap = 0): Rule | undefined {
  switch (e.type) {
    case "make": return e.cap ? "make.buffer" : "make";
    case "exit": return e.stopped.length ? "exit" : undefined;
    case "cancel": return e.again ? undefined : "cancel";
    case "unlock": return e.woke === null ? undefined : "unlock";
    case "put": return e.woke ? undefined : "put";
    case "block": switch (e.wait.kind) {
      case "send": return cap ? "send.full" : "send";
      case "recv": return "receive";
      case "select": return "wait.select";
      case "wg": return "wait.wg";
      case "lock": return "wait.lock";
      case "sleep": return "sleep";
      default: return undefined;
    }
    default: return e.type in rules ? (e.type as Rule) : undefined;
  }
}
