import { createStore } from "zustand/vanilla";
import type { GoProgram } from "@/sim";
import type { Session } from "@/player/session";
import { challenges } from "./challenges";
import { examples } from "./examples";
import { isProblem, open, read, type Problem } from "./open";
import { picksOf, type Shared } from "./link";

export interface Bench {
  text: string;
  /** The last program that could run. While `problem` is set, it no longer matches the text. */
  program: GoProgram;
  session: Session;
  problem: Problem | null;
  index: number;
  playing: boolean;
  speed: number;
  /** The challenge being worked on. */
  challenge: string | null;
  /** The learner asked to see the answer, and it is still there. */
  shown: boolean;
  /** The learner's own program, while a challenge is open. */
  mine: string | null;
  /** Text that was replaced, so it can be brought back. */
  replaced: { text: string; challenge: string | null } | null;
  edit: (text: string) => void;
  /** Reads the text again. Called shortly after typing stops. */
  check: () => void;
  load: (next: Shared, keep?: boolean) => void;
  /** Opens a challenge, with whatever the learner had written there before. */
  take: (id: string) => void;
  /** Puts other code into the challenge that is open: its first version, or an answer. */
  swap: (code: string) => void;
  undo: () => void;
  /** Lets this goroutine go next, or takes this case, and shows the step that follows. */
  choose: (at: number, value: number) => void;
  /** Runs the program again with these picks. */
  follow: (picks: number[]) => void;
  seek: (index: number) => void;
  advance: () => void;
  play: () => void;
  pause: () => void;
  setSpeed: (speed: number) => void;
}

/** Without storage, drafts still last until the page is closed. */
const held = new Map<string, string>();
const get = (key: string) => { try { return localStorage.getItem(key); } catch { return held.get(key) ?? null; } };
const put = (key: string, text: string) => { held.set(key, text); try { localStorage.setItem(key, text); } catch {} };
/** The learner's own program, and one draft for each challenge. */
const place = (challenge: string | null) => (challenge ? `sandbox:${challenge}` : "sandbox");
const seen = (challenge: string | null) => `${place(challenge)}:shown`;
/** The last version of a draft that could run. */
const worked = (challenge: string | null) => `${place(challenge)}:worked`;
const OPEN = "sandbox-open";
/** What was open on the last visit. */
export const remembered = () => ({ challenge: challenges.find((c) => c.id === get(OPEN))?.id ?? null, code: get(place(null)) });

export const createBench = () => createStore<Bench>()((set, now) => {
  const show = (text: string, picks: number[] = []): Partial<Bench> => {
    const program = read(text);
    if (isProblem(program)) return { text, problem: program, playing: false };
    const session = open(program, picks);
    if (isProblem(session)) return { text, problem: session, playing: false };
    return { text, program, session, problem: null, index: 0, playing: false };
  };
  /** A draft with a mistake in it gets the picture of its own last version that worked, not the one of whatever was open before. */
  const draw = (text: string, challenge: string | null, picks?: number[]): Partial<Bench> => {
    const next = show(text, picks);
    if (!next.problem) { put(worked(challenge), text); return next; }
    const old = get(worked(challenge)) ?? challenges.find((c) => c.id === challenge)?.code;
    return old ? { ...show(old), ...next } : next;
  };
  /** The learner's own text, unless there is nothing in it to lose. */
  const own = () => { const { text, challenge, mine } = now(); return challenge ? mine : text.trim() !== "" && !examples.some((e) => e.code === text) ? text : null; };
  const first = examples[0].code;
  const program = read(first) as GoProgram;
  return {
    text: first, program, session: open(program) as Session, problem: null, index: 0, playing: false, speed: 1, challenge: null, shown: false, mine: null, replaced: null,
    edit: (text) => { put(place(now().challenge), text); set({ text, playing: false }); },
    check: () => { const { text, program, problem } = now(); if (problem || text !== program.source) set(draw(text, now().challenge)); },
    load: ({ code, picks }, keep = false) => {
      const text = own();
      put(place(null), code);
      put(OPEN, "");
      set({ ...draw(code, null, picks), challenge: null, shown: false, mine: null, replaced: keep && text !== null && text !== code ? { text, challenge: null } : null });
    },
    take: (id) => {
      const c = challenges.find((c) => c.id === id);
      if (!c) return;
      const mine = own();
      put(OPEN, id);
      set({ ...draw(get(place(id)) ?? c.code, id), challenge: id, shown: get(seen(id)) === "yes", mine, replaced: null });
    },
    swap: (code) => {
      const { text, challenge } = now();
      const shown = challenges.some((c) => c.answer === code);
      put(place(challenge), code);
      put(seen(challenge), shown ? "yes" : "");
      set({ ...draw(code, challenge), shown, replaced: text === code || challenges.some((c) => c.code === text || c.answer === text) ? null : { text, challenge } });
    },
    undo: () => {
      const { replaced } = now();
      if (!replaced) return;
      put(place(replaced.challenge), replaced.text);
      put(OPEN, replaced.challenge ?? "");
      put(seen(replaced.challenge), "");
      set({ ...draw(replaced.text, replaced.challenge), challenge: replaced.challenge, shown: false, replaced: null });
    },
    choose: (at, value) => {
      const { program, session, index } = now();
      if (session.run.choices[at].picked === value) return now().seek(index + 1);
      const next = open(program, [...picksOf(session.run).slice(0, at), value]);
      if (isProblem(next)) return;
      // Everything up to here is the same, so the scene stays where it is and only the next step is new.
      set({ session: next, index: Math.min(index + 1, next.run.snapshots.length - 1), playing: false });
    },
    follow: (picks) => { const next = open(now().program, picks); if (!isProblem(next)) set({ session: next, index: 0, playing: true }); },
    seek: (index) => set((s) => ({ index: Math.max(0, Math.min(s.session.run.snapshots.length - 1, index)), playing: false })),
    advance: () => set((s) => { const end = s.session.run.snapshots.length - 1; const index = Math.min(end, s.index + 1); return { index, playing: s.playing && index < end }; }),
    play: () => set((s) => (s.problem ? {} : { playing: true, index: s.index >= s.session.run.snapshots.length - 1 ? 0 : s.index })),
    pause: () => set({ playing: false }),
    setSpeed: (speed) => set({ speed }),
  };
});
