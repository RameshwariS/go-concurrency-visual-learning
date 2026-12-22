/**
 * The simulation engine. Pure TypeScript with no UI imports.
 *
 * A Program is plain data: channels, goroutines and the statements they run.
 * `run()` turns it into a list of Snapshots. Each snapshot is a complete picture
 * of the world, so stepping backward or scrubbing is just picking another index.
 */

export type Val = number | string | boolean;
export type Env = Readonly<Record<string, Val>>;
export type Expr = Val | ((env: Env) => Val);

/** A name for a source line. Lines are tagged in the source with `//@label`. */
export type Label = string;

export type SelectCase =
  | { send: string; value: Expr; at: Label; body?: Stmt[] }
  | { recv: string; into?: string; ok?: string; at: Label; body?: Stmt[] };

export type Stmt =
  /** `zero` is what a receive returns once the channel is closed and empty. */
  | { do: "make"; ch: string; cap?: number; zero?: Val; at: Label }
  /** `var ch chan T`, or `ch = nil` */
  | { do: "nil"; ch: string; at: Label }
  /** A quiet assignment takes no step of its own. */
  | { do: "let"; name: string; value: Expr; at: Label; quiet?: boolean }
  /** With `wg`, this is `wg.Go(func() { ... })` */
  | { do: "go"; name: Expr; body: Stmt[]; env?: Record<string, Expr>; wg?: string; at: Label; end?: Label }
  | { do: "send"; ch: string; value: Expr; at: Label }
  | { do: "recv"; ch: string; into?: string; ok?: string; at: Label }
  | { do: "close"; ch: string; at: Label }
  /** `for v := range ch` */
  | { do: "range"; ch: string; into?: string; body: Stmt[]; at: Label }
  /** `for i := range n` */
  | { do: "repeat"; times: Expr; as?: string; body: Stmt[] }
  | { do: "forever"; body: Stmt[] }
  /** Runs when the function returns. Several run last to first. */
  | { do: "defer"; body: Stmt[] }
  | { do: "if"; when: (env: Env) => boolean; then: Stmt[]; else?: Stmt[] }
  /**
   * Leaves the enclosing loop, even from inside a select (Go needs a label for that).
   * `outer` skips that many loops first. With `select`, only the select ends, as a plain Go `break` does.
   */
  | { do: "break"; outer?: number; select?: boolean }
  | { do: "continue"; outer?: number }
  | { do: "return" }
  | { do: "select"; cases: SelectCase[]; default?: { at: Label; body?: Stmt[] }; at: Label; /** Set when it stands for a plain check, such as `ctx.Err()`. */ text?: string }
  | { do: "switch"; arms: { /** Missing for `default`, which comes last. */ when?: (env: Env) => boolean; body: Stmt[] }[] }
  /** A plain function call. A `return` inside only leaves this body, and its defers run at the end of it. */
  | { do: "call"; body: Stmt[] }
  /** `text` is the function that printed, when it isn't Println. */
  | { do: "print"; value: Expr; at: Label; text?: string }
  /** `len(ch)` */
  | { do: "len"; ch: string; into: string; at: Label }
  /** A new WaitGroup or Mutex in every round of a loop. Takes no step of its own. */
  | { do: "fresh"; what: string; at: Label }
  | { do: "sleep"; ms: Expr; at: Label }
  /**
   * `time.After(d)`: a channel that receives one value when the time is up.
   * A name ending in "@" gives each goroutine a channel of its own.
   */
  | { do: "after"; ch: string; ms: Expr; at: Label }
  /** `context.WithCancel`, or `context.WithTimeout` when `ms` is set. `ch` is its Done channel. */
  | { do: "ctx"; ch: string; ms?: Expr; at: Label }
  /** `cancel()`. Calling it again does nothing. */
  | { do: "cancel"; ch: string; at: Label }
  /** `ctx.Err()`. It only takes a step while the context is still going, because the answer can change then. */
  | { do: "err"; ch: string; into: string; at: Label }
  | { do: "wg.add"; wg: string; n: number; at: Label }
  | { do: "wg.done"; wg: string; at: Label }
  | { do: "wg.wait"; wg: string; at: Label }
  | { do: "lock"; mu: string; at: Label }
  | { do: "unlock"; mu: string; at: Label }
  /** Shared memory, with no synchronization of its own */
  | { do: "read"; mem: string; into: string; at: Label }
  | { do: "write"; mem: string; value: Expr; at: Label };

export interface Program {
  /** Go source. Lines are tagged with `//@label`, unless `at` says where each label is. */
  source: string;
  at?: Record<Label, number>;
  /** For programs that never end: how many steps to show. */
  steps?: number;
  main: Stmt[];
  /** Label of the line that opens main, and of its closing brace. */
  start?: Label;
  end?: Label;
  /** Initial values of shared variables. */
  mem?: Record<string, Val>;
}

/** A value on the move. The id survives a send, so a UI can follow one value. */
export interface Token {
  readonly id: number;
  readonly value: Val;
  /** The goroutine that produced it, or -1 for a timer. */
  readonly by: number;
}

export type WaitKind =
  | "send" | "recv" | "nil-send" | "nil-recv" | "select" | "select-empty" | "wg" | "lock" | "sleep";

export interface Wait {
  kind: WaitKind;
  /** Channels, wait group or mutex it waits on. Empty for `select {}`. */
  on: string[];
}

/**
 * ready: running, or able to run as soon as it is scheduled
 * blocked: parked until another goroutine does something
 * done: returned. stopped: still alive when the program ended
 */
export type Status = "ready" | "blocked" | "done" | "panicked" | "stopped";

export interface Goroutine {
  /** Set after printing. The value it held is let go on its next step. */
  printed?: boolean;
  id: number;
  name: string;
  parent: number | null;
  status: Status;
  /** Line it last executed, or is blocked on. Null until it runs. */
  at: Label | null;
  /** Line it will execute next. Null when there is none. */
  next: Label | null;
  wait: Wait | null;
  /** The value it is about to send, or has just received. */
  hand: Token | null;
  vars: Record<string, Val>;
  /** Machine state: which code it runs, where it is, and its loop counters. */
  block: number;
  pc: number;
  loops: Record<string, number>;
  /** It was blocked sending when the channel closed, so it panics when it next runs. */
  doomed: boolean;
}

export interface Channel {
  name: string;
  /** A nil channel has no buffer and no queue. */
  state: "open" | "closed" | "nil";
  cap: number;
  zero: Val;
  /** What ended a context, in the words of `ctx.Err()`. */
  cause?: string;
  buffer: Token[];
  /** Ids of goroutines waiting, first come first served. */
  senders: number[];
  receivers: number[];
}

export interface WaitGroup { name: string; count: number; waiters: number[] }
export interface Mutex { name: string; holder: number | null; waiters: number[] }
export interface Memory { name: string; value: Val; by: number | null }
/** Wakes a goroutine, puts a value in a channel, or closes a context's Done channel. */
export interface Timer { due: number; does: "wake" | "fire" | "expire"; g?: number; ch?: string }
/** The earlier of two accesses that nothing orders. */
export interface Race { g: number; at: Label | null; write: boolean }

export type SimEvent =
  | { type: "start"; g: number }
  | { type: "make"; g: number; ch: string; cap: number }
  | { type: "nil"; g: number; ch: string }
  | { type: "let"; g: number; name: string; token: Token }
  | { type: "spawn"; g: number; child: number }
  | { type: "block"; g: number; wait: Wait }
  /** A sender and a receiver are both at the channel. The value has not moved yet. */
  | { type: "meet"; g: number; ch: string; from: number; to: number; token: Token }
  | { type: "pass"; g: number; ch: string; from: number; to: number; token: Token }
  /** Into the buffer, or out of it. `g` is the goroutine whose value moves. */
  | { type: "put"; g: number; ch: string; token: Token; woke: boolean }
  | { type: "take"; g: number; ch: string; token: Token }
  /** A receive from a closed, empty channel. */
  | { type: "zero"; g: number; ch: string; woke: boolean }
  | { type: "close"; g: number; ch: string; woke: number[] }
  | { type: "ctx"; g: number; ch: string; ms: number | null }
  | { type: "cancel"; g: number; ch: string; woke: number[]; again: boolean }
  /** Nobody could run, so the clock moved to the next timer. */
  | { type: "tick"; now: number; ms: number; woke: number[]; ch: string[] }
  | { type: "default"; g: number }
  /** `ctx.Err()` is asked while nothing has ended the context yet. */
  | { type: "err"; g: number; ch: string }
  | { type: "len"; g: number; ch: string; token: Token }
  | { type: "print"; g: number; text: string }
  | { type: "wg.add"; g: number; wg: string; count: number }
  | { type: "wg.done"; g: number; wg: string; count: number; woke: number[] }
  | { type: "wg.pass"; g: number; wg: string }
  | { type: "lock"; g: number; mu: string }
  | { type: "unlock"; g: number; mu: string; woke: number | null }
  | { type: "read"; g: number; mem: string; token: Token; race?: Race }
  | { type: "write"; g: number; mem: string; token: Token; old: Val; race?: Race }
  | { type: "end"; g: number }
  | { type: "exit"; g: number; stopped: number[] }
  | { type: "panic"; g: number; message: string; fatal: boolean }
  | { type: "deadlock"; stuck: number[] }
  /** The simulation stopped watching. The program would go on. */
  | { type: "running" };

export type Outcome =
  | { kind: "exit"; code: 0; stopped: number[] }
  | { kind: "deadlock"; code: 2; message: string; trace: string }
  | { kind: "panic"; code: 2; message: string; trace: string }
  | { kind: "running" };

export interface World {
  goroutines: Goroutine[];
  channels: Record<string, Channel>;
  waitGroups: Record<string, WaitGroup>;
  mutexes: Record<string, Mutex>;
  memory: Record<string, Memory>;
  output: string[];
  /** Simulated milliseconds. The clock only moves when no goroutine can run. */
  now: number;
  timers: Timer[];
}

export interface Snapshot extends World {
  index: number;
  event: SimEvent;
  /** Set on the last snapshot only. */
  outcome: Outcome | null;
}

/** A moment where Go does not say what happens next. */
export interface Choice {
  kind: "goroutine" | "case";
  options: number[];
  picked: number;
  /** Index of the snapshot that follows from it. */
  step: number;
}

export interface Run {
  snapshots: Snapshot[];
  outcome: Outcome;
  /** Every open choice in order. Replaying the picks gives the same run. */
  choices: Choice[];
}
