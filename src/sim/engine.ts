import { compile, isSilent, reaches, type Compiled, type Instr } from "./compile";
import { markRaces } from "./races";
import type {
  Channel, Choice, Env, Expr, Goroutine, Outcome, Program, Run, SimEvent, Snapshot, Token, Val, Wait, World,
} from "./types";
import { Unfit } from "./unfit";

export interface Machine {
  readonly compiled: Compiled;
  world: World;
  /** The goroutine that ran last. */
  current: number;
  tokens: number;
  outcome: Outcome | null;
}

/** One thing that could happen next: a goroutine runs, and if it is at a select, a case is picked. */
export interface Move { g: number; case?: number }

type Emit = (event: SimEvent) => void;

const value = (e: Expr, env: Env): Val => (typeof e === "function" ? e(env) : e);

export function boot(program: Program): Machine {
  const m: Machine = {
    compiled: compile(program),
    world: { goroutines: [], channels: {}, waitGroups: {}, mutexes: {}, memory: {}, output: [], now: 0, timers: [] },
    current: 0,
    tokens: 0,
    outcome: null,
  };
  for (const [name, v] of Object.entries(program.mem ?? {})) m.world.memory[name] = { name, value: v, by: null };
  spawn(m, "main", 0, null, {});
  m.world.goroutines[0].at = program.start ?? null;
  return m;
}

/** Tokens and waits are never changed in place, so copies can share them. */
export const fork = (m: Machine): Machine => ({ ...m, world: copy(m.world) });

function copy(w: World): World {
  const each = <T,>(all: Record<string, T>, f: (v: T) => T) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, f(v)]));
  return {
    goroutines: w.goroutines.map((g) => ({ ...g, vars: { ...g.vars }, loops: { ...g.loops } })),
    channels: each(w.channels, (c) => ({ ...c, buffer: [...c.buffer], senders: [...c.senders], receivers: [...c.receivers] })),
    waitGroups: each(w.waitGroups, (g) => ({ ...g, waiters: [...g.waiters] })),
    mutexes: each(w.mutexes, (m) => ({ ...m, waiters: [...m.waiters] })),
    memory: each(w.memory, (c) => ({ ...c })),
    output: [...w.output], now: w.now, timers: [...w.timers],
  };
}

function spawn(m: Machine, wanted: string, block: number, parent: number | null, vars: Record<string, Val>): Goroutine {
  // "worker #" becomes worker 1, worker 2 and so on.
  let name = wanted;
  for (let n = 1; wanted.includes("#") && (n === 1 || m.world.goroutines.some((g) => g.name === name)); n++) name = wanted.replace("#", String(n));
  const g: Goroutine = {
    id: m.world.goroutines.length, name, parent, status: "ready", at: null, next: null, wait: null, hand: null,
    vars, block, pc: 0, loops: {}, doomed: false,
  };
  m.world.goroutines.push(g);
  settle(m, g);
  return g;
}

const codeOf = (m: Machine, g: Goroutine) => m.compiled.blocks[g.block].code;
const instrOf = (m: Machine, g: Goroutine): Instr | undefined => codeOf(m, g)[g.pc];

/** Runs control flow, which takes no time, up to the next instruction that does. */
function settle(m: Machine, g: Goroutine) {
  const code = codeOf(m, g);
  const known = (i: Instr) => i.do === "err" && !!m.world.channels[i.ch]?.cause;
  for (let spins = 0; g.pc < code.length && (isSilent(code[g.pc]) || known(code[g.pc])); spins++) {
    if (spins > 10_000) throw new Unfit(`\`${g.name}\` loops without doing anything, so there is nothing to show.`);
    const i = code[g.pc];
    if (i.do === "jump") g.pc = i.to;
    else if (i.do === "let") { g.vars[i.name] = value(i.value, g.vars); g.pc++; }
    else if (i.do === "after") {
      // A new timer replaces the one from the last time around a loop.
      const ch = own(i.ch, g);
      m.world.timers = m.world.timers.filter((t) => t.ch !== ch);
      m.world.channels[ch] = channel(ch, "open", 1);
      m.world.timers.push({ due: m.world.now + Number(value(i.ms, g.vars)), does: "fire", ch });
      g.pc++;
    }
    else if (i.do === "fresh") {
      const [group, mu] = [m.world.waitGroups[i.what], m.world.mutexes[i.what]];
      if (group?.count || (mu && mu.holder !== null)) throw new Unfit(`Every round of the loop makes a new \`${i.what}\`, but the old one is still in use. The sandbox can only show one of them, so make it before the loop.`, i.at);
      g.pc++;
    }
    else if (i.do === "err") { g.vars[i.into] = m.world.channels[i.ch].cause!; g.pc++; }
    else if (i.do === "reset") { g.loops[i.slot] = 0; g.pc++; }
    else if (i.do === "unless") g.pc = i.when(g.vars) ? g.pc + 1 : i.to;
    else if (i.do === "count") {
      const n = g.loops[i.slot];
      if (n >= Number(value(i.times, g.vars))) g.pc = i.exit;
      else {
        if (i.as) g.vars[i.as] = n;
        g.loops[i.slot] = n + 1;
        g.pc++;
      }
    }
  }
  const next = code[g.pc];
  g.next = next && "at" in next ? next.at : (m.compiled.blocks[g.block].end ?? null);
}

function finish(m: Machine, g: Goroutine, to = g.pc + 1) {
  g.status = "ready";
  g.wait = null;
  g.pc = to;
  settle(m, g);
}

const channel = (name: string, state: Channel["state"], cap = 0, zero: Val = 0): Channel => ({ name, state, cap, zero, buffer: [], senders: [], receivers: [] });

/** "timer@" is a different channel for each goroutine. */
export const own = (name: string, g: { id: number }) => (name.endsWith("@") ? name + g.id : name);

/** Takes a goroutine out of every queue it is waiting in. */
function leave(m: Machine, o: Goroutine) {
  for (const c of Object.values(m.world.channels)) {
    c.senders = c.senders.filter((id) => id !== o.id);
    c.receivers = c.receivers.filter((id) => id !== o.id);
  }
}
/** The select case, or the plain statement, that a parked goroutine is waiting in. */
function parkedIn(m: Machine, o: Goroutine, ch: string, side: "send" | "recv") {
  const at = instrOf(m, o)!;
  if (at.do !== "select") return { stmt: at, to: o.pc + 1 };
  const c = at.cases.find((c) => (side === "send" ? "send" in c && c.send === ch : "recv" in c && own(c.recv, o) === ch))!;
  return { stmt: c, to: c.to };
}
/** Completes a parked receive. */
function accept(m: Machine, o: Goroutine, ch: string, v: Val, ok: boolean) {
  const { stmt, to } = parkedIn(m, o, ch, "recv");
  leave(m, o);
  if ("into" in stmt && stmt.into && !("do" in stmt && stmt.do === "range" && !ok)) o.vars[stmt.into] = v;
  if ("ok" in stmt && stmt.ok) o.vars[stmt.ok] = ok;
  if ("at" in stmt) o.at = stmt.at;
  finish(m, o, "do" in stmt && stmt.do === "range" && !ok ? stmt.exit : to);
}
/** Closes a channel. Waiting receivers get the zero value, and waiting senders will panic. */
function shut(m: Machine, c: Channel) {
  c.state = "closed";
  const receivers = c.receivers.map((id) => m.world.goroutines[id]);
  const senders = c.senders.map((id) => m.world.goroutines[id]);
  for (const s of senders) { leave(m, s); s.status = "ready"; s.wait = null; s.doomed = true; }
  return {
    woke: [...receivers, ...senders].map((o) => o.id),
    /** Call after announcing the close, so the wake-ups come second. */
    wake(emit: Emit) {
      for (const r of receivers) {
        accept(m, r, c.name, c.zero, false);
        r.hand = null;
        emit({ type: "zero", g: r.id, ch: c.name, woke: true });
      }
    },
  };
}

function chan(m: Machine, name: string): Channel {
  const ch = m.world.channels[name];
  if (!ch) throw new Error(`Channel "${name}" is used before it is made or declared nil`);
  return ch;
}

const canSend = (c: Channel) => c.state === "closed" || (c.state === "open" && (c.receivers.length > 0 || c.buffer.length < c.cap));
const canRecv = (c: Channel) => c.state !== "nil" && (c.buffer.length > 0 || c.senders.length > 0 || c.state === "closed");

function readyCases(m: Machine, i: Extract<Instr, { do: "select" }>, g: Goroutine): number[] {
  return i.cases.flatMap((c, n) => (("send" in c ? canSend(chan(m, c.send)) : canRecv(chan(m, own(c.recv, g)))) ? [n] : []));
}

/** Everything that could happen next. Empty when every goroutine is stuck. */
export function moves(m: Machine): Move[] {
  if (m.outcome) return [];
  return m.world.goroutines.flatMap((g): Move[] => {
    if (g.status !== "ready") return [];
    const i = instrOf(m, g);
    if (g.doomed || i?.do !== "select") return [{ g: g.id }];
    const ready = readyCases(m, i, g);
    return ready.length > 1 ? ready.map((c) => ({ g: g.id, case: c })) : [{ g: g.id }];
  });
}

export function step(m: Machine, move: Move, emit: Emit) {
  const w = m.world;
  const g = w.goroutines[move.g];
  const i = instrOf(m, g);
  m.current = g.id;
  if (g.printed) { g.hand = null; g.printed = false; }

  const token = (v: Val): Token => {
    if (g.hand?.value === v) return g.hand;
    return (g.hand = { id: m.tokens++, value: v, by: g.id });
  };
  const block = (wait: Wait) => {
    g.status = "blocked";
    g.wait = wait;
    emit({ type: "block", g: g.id, wait });
  };
  const crash = (message: string, fatal = false) => {
    g.status = "panicked";
    stopOthers(g.id);
    m.outcome = { kind: "panic", code: 2, message: `${fatal ? "fatal error" : "panic"}: ${message}`, trace: `goroutine ${g.id + 1} [running]:` };
    emit({ type: "panic", g: g.id, message, fatal });
  };
  const stopOthers = (id: number) => {
    // One that only had to return has done all its work, so it doesn't count as cut off.
    for (const o of w.goroutines) if (o.id !== id && o.status === "ready" && !o.doomed && !instrOf(m, o) && !m.compiled.blocks[o.block].wg) {
      Object.assign(o, { status: "done", at: m.compiled.blocks[o.block].end ?? o.at, next: null, hand: null });
    }
    const alive = w.goroutines.filter((o) => o.id !== id && (o.status === "ready" || o.status === "blocked"));
    for (const o of alive) o.status = "stopped";
    return alive.map((o) => o.id);
  };

  if (g.doomed) return crash("send on closed channel");

  if (!i) {
    const { end, wg } = m.compiled.blocks[g.block];
    if (end) g.at = end;
    g.next = null;
    g.hand = null;
    if (g.id === 0) {
      g.status = "done";
      const stopped = stopOthers(0);
      m.outcome = { kind: "exit", code: 0, stopped };
      return emit({ type: "exit", g: 0, stopped });
    }
    g.status = "done";
    // With wg.Go, returning and counting down are one moment.
    if (wg) return wgDone(wg);
    return emit({ type: "end", g: g.id });
  }

  if ("at" in i) g.at = i.at;
  /** A loop makes the same channel again. That only works out when nobody can still use the old one. */
  const replace = (ch: string) => {
    if (!w.channels[ch]) return;
    const user = w.goroutines.find((o) => o.id !== g.id && (o.status === "ready" || o.status === "blocked") && reaches(m.compiled.blocks, o.block, o.pc, ch));
    if (user) throw new Unfit(`This makes a new \`${ch}\` while \`${user.name}\` still uses the old one. The sandbox can only show one of them, so make it before the loop.`, "at" in i ? i.at : undefined);
    w.timers = w.timers.filter((t) => t.ch !== ch);
  };

  switch (i.do) {
    case "make":
      replace(i.ch);
      w.channels[i.ch] = channel(i.ch, "open", i.cap, i.zero);
      finish(m, g);
      return emit({ type: "make", g: g.id, ch: i.ch, cap: i.cap ?? 0 });
    case "nil":
      w.channels[i.ch] = channel(i.ch, "nil");
      finish(m, g);
      return emit({ type: "nil", g: g.id, ch: i.ch });
    case "let": {
      const v = value(i.value, g.vars);
      g.vars[i.name] = v;
      g.hand = { id: m.tokens++, value: v, by: g.id };
      finish(m, g);
      return emit({ type: "let", g: g.id, name: i.name, token: g.hand });
    }
    case "go": {
      if (i.wg) wg(i.wg).count++;
      const vars = { ...g.vars };
      for (const [k, e] of Object.entries(i.env ?? {})) vars[k] = value(e, g.vars);
      const child = spawn(m, String(value(i.name, g.vars)), i.block, g.id, vars);
      finish(m, g);
      return emit({ type: "spawn", g: g.id, child: child.id });
    }
    case "send":
      return send(i.ch, value(i.value, g.vars), g.pc + 1);
    case "recv":
      return recv(i.ch, (v, ok) => {
        if (i.into) g.vars[i.into] = v;
        if (i.ok) g.vars[i.ok] = ok;
        finish(m, g);
      });
    case "range":
      return recv(i.ch, (v, ok) => {
        if (ok && i.into) g.vars[i.into] = v;
        finish(m, g, ok ? g.pc + 1 : i.exit);
      });
    case "close": {
      const c = chan(m, i.ch);
      if (c.state === "nil") return crash("close of nil channel");
      if (c.state === "closed") return crash("close of closed channel");
      const { woke, wake } = shut(m, c);
      finish(m, g);
      emit({ type: "close", g: g.id, ch: i.ch, woke });
      return wake(emit);
    }
    case "ctx": {
      const ms = i.ms === undefined ? null : Number(value(i.ms, g.vars));
      replace(i.ch);
      w.channels[i.ch] = channel(i.ch, "open");
      if (ms !== null) w.timers.push({ due: w.now + ms, does: "expire", ch: i.ch });
      finish(m, g);
      return emit({ type: "ctx", g: g.id, ch: i.ch, ms });
    }
    case "cancel": {
      const c = chan(m, i.ch);
      const again = c.state === "closed";
      w.timers = w.timers.filter((t) => t.ch !== i.ch);
      if (!again) c.cause = "context canceled";
      const { woke, wake } = again ? { woke: [], wake() {} } : shut(m, c);
      finish(m, g);
      emit({ type: "cancel", g: g.id, ch: i.ch, woke, again });
      return wake(emit);
    }
    case "sleep":
      w.timers.push({ due: w.now + Number(value(i.ms, g.vars)), does: "wake", g: g.id });
      return block({ kind: "sleep", on: [] });
    case "select": {
      const ready = readyCases(m, i, g);
      if (ready.length) {
        const n = move.case ?? ready[0];
        const c = i.cases[n];
        g.at = c.at;
        if ("send" in c) return send(c.send, value(c.value, g.vars), c.to);
        return recv(c.recv, (v, ok) => {
          if (c.into) g.vars[c.into] = v;
          if (c.ok) g.vars[c.ok] = ok;
          finish(m, g, c.to);
        });
      }
      if (i.default) {
        g.at = i.default.at;
        finish(m, g, i.default.to);
        return emit({ type: "default", g: g.id });
      }
      for (const c of i.cases) {
        const [name, queue] = "send" in c ? ([c.send, "senders"] as const) : ([own(c.recv, g), "receivers"] as const);
        const ch = chan(m, name);
        if (ch.state !== "nil" && !ch[queue].includes(g.id)) ch[queue].push(g.id);
      }
      return block({ kind: i.cases.length ? "select" : "select-empty", on: i.cases.map((c) => ("send" in c ? c.send : own(c.recv, g))) });
    }
    case "err":
      g.vars[i.into] = "<nil>";
      finish(m, g);
      return emit({ type: "err", g: g.id, ch: i.ch });
    case "len": {
      const n = chan(m, i.ch).buffer.length;
      g.vars[i.into] = n;
      g.hand = { id: m.tokens++, value: n, by: g.id };
      finish(m, g);
      return emit({ type: "len", g: g.id, ch: i.ch, token: g.hand });
    }
    case "print": {
      const text = String(value(i.value, g.vars));
      w.output.push(text);
      g.printed = true;
      finish(m, g);
      return emit({ type: "print", g: g.id, text });
    }
    case "wg.add": {
      const group = wg(i.wg);
      group.count += i.n;
      if (group.count < 0) return crash("sync: negative WaitGroup counter");
      finish(m, g);
      return emit({ type: "wg.add", g: g.id, wg: i.wg, count: group.count });
    }
    case "wg.done":
      finish(m, g);
      return wgDone(i.wg);
    case "wg.wait": {
      const group = wg(i.wg);
      if (group.count > 0) {
        group.waiters.push(g.id);
        return block({ kind: "wg", on: [i.wg] });
      }
      finish(m, g);
      return emit({ type: "wg.pass", g: g.id, wg: i.wg });
    }
    case "lock": {
      const mu = mutex(i.mu);
      if (mu.holder !== null) {
        mu.waiters.push(g.id);
        return block({ kind: "lock", on: [i.mu] });
      }
      mu.holder = g.id;
      finish(m, g);
      return emit({ type: "lock", g: g.id, mu: i.mu });
    }
    case "unlock": {
      const mu = mutex(i.mu);
      if (mu.holder === null) return crash("sync: unlock of unlocked mutex", true);
      mu.holder = null;
      // A woken waiter has to try again. Another goroutine can take the lock before it does.
      const woke = mu.waiters.shift() ?? null;
      if (woke !== null) { w.goroutines[woke].status = "ready"; w.goroutines[woke].wait = null; }
      finish(m, g);
      return emit({ type: "unlock", g: g.id, mu: i.mu, woke });
    }
    case "read": {
      const cell = memory(i.mem);
      g.hand = { id: m.tokens++, value: cell.value, by: g.id };
      g.vars[i.into] = cell.value;
      finish(m, g);
      return emit({ type: "read", g: g.id, mem: i.mem, token: g.hand });
    }
    case "write": {
      const cell = memory(i.mem);
      const t = token(value(i.value, g.vars));
      const old = cell.value;
      cell.value = t.value;
      cell.by = g.id;
      g.hand = null;
      finish(m, g);
      return emit({ type: "write", g: g.id, mem: i.mem, token: t, old });
    }
    case "jump": case "unless": case "count": case "reset": case "after": case "fresh":
      throw new Error("Control flow should already be settled");
  }

  function wg(name: string) {
    return (w.waitGroups[name] ??= { name, count: 0, waiters: [] });
  }
  function mutex(name: string) {
    return (w.mutexes[name] ??= { name, holder: null, waiters: [] });
  }
  function memory(name: string) {
    const cell = w.memory[name];
    if (!cell) throw new Error(`Shared variable "${name}" has no initial value`);
    return cell;
  }
  function wgDone(name: string) {
    const group = wg(name);
    group.count--;
    if (group.count < 0) return crash("sync: negative WaitGroup counter");
    const woke = group.count === 0 ? group.waiters.splice(0) : [];
    for (const id of woke) finish(m, w.goroutines[id]);
    emit({ type: "wg.done", g: g.id, wg: name, count: group.count, woke });
  }

  /** The value a parked sender is holding. */
  function offer(o: Goroutine, ch: string): Token {
    const { stmt } = parkedIn(m, o, ch, "send");
    if ("at" in stmt) o.at = stmt.at;
    const v = "value" in stmt && stmt.value !== undefined ? value(stmt.value as Expr, o.vars) : 0;
    if (o.hand?.value !== v) o.hand = { id: m.tokens++, value: v, by: o.id };
    return o.hand!;
  }
  function handOver(from: Goroutine, to: Goroutine, ch: string, t: Token, complete: () => void) {
    for (const o of [from, to]) { o.status = "ready"; o.wait = null; }
    emit({ type: "meet", g: g.id, ch, from: from.id, to: to.id, token: t });
    from.hand = null;
    to.hand = t;
    complete();
    emit({ type: "pass", g: g.id, ch, from: from.id, to: to.id, token: t });
  }

  function send(ch: string, v: Val, to: number) {
    const c = chan(m, ch);
    const t = token(v);
    if (c.state === "nil") return block({ kind: "nil-send", on: [ch] });
    if (c.state === "closed") return crash("send on closed channel");
    if (c.receivers.length) {
      const r = w.goroutines[c.receivers[0]];
      const { stmt } = parkedIn(m, r, ch, "recv");
      if ("at" in stmt) r.at = stmt.at;
      return handOver(g, r, ch, t, () => { accept(m, r, ch, t.value, true); finish(m, g, to); });
    }
    if (c.buffer.length < c.cap) {
      c.buffer.push(t);
      g.hand = null;
      finish(m, g, to);
      return emit({ type: "put", g: g.id, ch, token: t, woke: false });
    }
    c.senders.push(g.id);
    block({ kind: "send", on: [ch] });
  }

  function recv(name: string, done: (v: Val, ok: boolean) => void) {
    const ch = own(name, g);
    const c = chan(m, ch);
    if (c.state === "nil") return block({ kind: "nil-recv", on: [ch] });
    if (c.buffer.length) {
      const t = c.buffer.shift()!;
      g.hand = t;
      done(t.value, true);
      emit({ type: "take", g: g.id, ch, token: t });
      if (c.senders.length) {
        // The slot that opened goes to whoever has waited longest to send.
        const s = w.goroutines[c.senders[0]];
        const next = offer(s, ch);
        const { to } = parkedIn(m, s, ch, "send");
        leave(m, s);
        c.buffer.push(next);
        s.hand = null;
        finish(m, s, to);
        emit({ type: "put", g: s.id, ch, token: next, woke: true });
      }
      return;
    }
    if (c.senders.length) {
      const s = w.goroutines[c.senders[0]];
      const t = offer(s, ch);
      const { to } = parkedIn(m, s, ch, "send");
      return handOver(s, g, ch, t, () => { leave(m, s); finish(m, s, to); done(t.value, true); });
    }
    if (c.state === "closed") {
      g.hand = null;
      done(c.zero, false);
      return emit({ type: "zero", g: g.id, ch, woke: false });
    }
    c.receivers.push(g.id);
    block({ kind: "recv", on: [ch] });
  }
}

/** The wait reasons a real Go stack dump prints. */
const REASON: Record<Wait["kind"], string> = {
  send: "chan send", recv: "chan receive", "nil-send": "chan send (nil chan)", "nil-recv": "chan receive (nil chan)",
  select: "select", "select-empty": "select (no cases)", wg: "sync.WaitGroup.Wait", lock: "sync.Mutex.Lock", sleep: "sleep",
};

/** Nobody can run. If a timer is pending, moves the clock to it and returns true. */
export function tick(m: Machine, emit: Emit): boolean {
  const w = m.world;
  if (!w.timers.length) return false;
  const due = Math.min(...w.timers.map((t) => t.due));
  const ready = w.timers.filter((t) => t.due === due);
  const ms = due - w.now;
  w.timers = w.timers.filter((t) => t.due !== due);
  w.now = due;
  const woke: number[] = [];
  const wakes: ((emit: Emit) => void)[] = [];
  for (const t of ready) {
    if (t.does === "wake") { woke.push(t.g!); finish(m, w.goroutines[t.g!]); continue; }
    const c = w.channels[t.ch!];
    if (t.does === "expire") {
      c.cause = "context deadline exceeded";
      const s = shut(m, c);
      woke.push(...s.woke);
      wakes.push(s.wake);
    } else if (c.receivers.length) {
      const r = w.goroutines[c.receivers[0]];
      accept(m, r, c.name, due, true);
      r.hand = null;
      woke.push(r.id);
    } else c.buffer.push({ id: m.tokens++, value: "time", by: -1 });
  }
  emit({ type: "tick", now: due, ms, woke, ch: ready.flatMap((t) => (t.ch ? [t.ch] : [])) });
  wakes.forEach((wake) => wake(emit));
  return true;
}

/** Called when nothing can move and main has not returned. */
export function deadlock(m: Machine, emit: Emit) {
  const stuck = m.world.goroutines.filter((g) => g.status === "blocked");
  m.outcome = {
    kind: "deadlock", code: 2, message: "fatal error: all goroutines are asleep - deadlock!",
    trace: stuck.map((g) => `goroutine ${g.id + 1} [${REASON[g.wait!.kind]}]:`).join("\n"),
  };
  emit({ type: "deadlock", stuck: stuck.map((g) => g.id) });
}

/** Decides who runs next, by name. Returning nothing lets the current goroutine keep going. */
export type Plan = (ready: string[], now: { last: string; world: World; /** How many times a goroutine was picked before this. */ turn: number }) => string | undefined;

export interface RunOptions {
  /** Picks for the open choices, in order. When they run out, `plan` decides. */
  picks?: readonly number[];
  plan?: Plan;
  /** Which ready select case to take. The first, unless this says otherwise. */
  pickCase?: (ready: number[]) => number;
  maxSteps?: number;
}

export function run(program: Program, { picks = [], plan, pickCase, maxSteps = program.steps ?? 1000 }: RunOptions = {}): Run {
  const m = boot(program);
  const snapshots: Snapshot[] = [];
  const choices: Choice[] = [];
  const emit: Emit = (event) =>
    snapshots.push({ index: snapshots.length, event: structuredClone(event), outcome: m.outcome, ...structuredClone(m.world) });
  const choose = (kind: Choice["kind"], options: number[], fallback: number) => {
    if (options.length === 1) return options[0];
    const picked = picks[choices.length] ?? fallback;
    if (!options.includes(picked)) throw new Error(`Pick ${choices.length} (${picked}) is not one of ${options}`);
    choices.push({ kind, options, picked, step: snapshots.length });
    return picked;
  };

  emit({ type: "start", g: 0 });
  for (let steps = 0; !m.outcome; steps++) {
    if (steps >= maxSteps) { m.outcome = { kind: "running" }; emit({ type: "running" }); break; }
    const open = moves(m);
    if (!open.length) {
      if (tick(m, emit)) continue;
      deadlock(m, emit);
      break;
    }
    const ids = [...new Set(open.map((o) => o.g))];
    const { goroutines } = m.world;
    const planned = ids.length > 1 ? plan?.(ids.map((id) => goroutines[id].name), { last: goroutines[m.current].name, world: m.world, turn: choices.filter((c) => c.kind === "goroutine").length }) : undefined;
    const g = choose("goroutine", ids, ids.find((id) => goroutines[id].name === planned) ?? (ids.includes(m.current) ? m.current : ids[0]));
    const cases = open.filter((o) => o.g === g);
    const ready = cases.map((o) => o.case!);
    const move = cases.length > 1 ? { g, case: choose("case", ready, pickCase?.(ready) ?? ready[0]) } : cases[0];
    step(m, move, emit);
  }
  markRaces(snapshots);
  return { snapshots, outcome: m.outcome!, choices };
}
