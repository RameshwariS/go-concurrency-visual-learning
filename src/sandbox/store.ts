import { createStore } from "zustand/vanilla";
import type { GoProgram } from "@/sim";
import type { Session } from "@/player/session";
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
  /** Text that was replaced by an example, so it can be brought back. */
  replaced: string | null;
  edit: (text: string) => void;
  /** Reads the text again. Called shortly after typing stops. */
  check: () => void;
  load: (next: Shared, keep?: boolean) => void;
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

const KEY = "sandbox";
/** The text from the last visit. */
export const remembered = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const remember = (text: string) => { try { localStorage.setItem(KEY, text); } catch {} };

export const createBench = () => createStore<Bench>()((set, get) => {
  const show = (text: string, picks: number[] = []): Partial<Bench> => {
    const program = read(text);
    if (isProblem(program)) return { text, problem: program, playing: false };
    const session = open(program, picks);
    if (isProblem(session)) return { text, problem: session, playing: false };
    return { text, program, session, problem: null, index: 0, playing: false };
  };
  const first = examples[0].code;
  const program = read(first) as GoProgram;
  return {
    text: first, program, session: open(program) as Session, problem: null, index: 0, playing: false, speed: 1, replaced: null,
    edit: (text) => { remember(text); set({ text, playing: false }); },
    check: () => { const { text, program, problem } = get(); if (problem || text !== program.source) set(show(text)); },
    load: ({ code, picks }, keep = false) => {
      const { text } = get();
      const own = keep && text.trim() !== "" && !examples.some((e) => e.code === text) ? text : null;
      remember(code);
      set({ ...show(code, picks), replaced: own });
    },
    undo: () => { const { replaced } = get(); if (replaced !== null) { remember(replaced); set({ ...show(replaced), replaced: null }); } },
    choose: (at, value) => {
      const { program, session, index } = get();
      if (session.run.choices[at].picked === value) return get().seek(index + 1);
      const next = open(program, [...picksOf(session.run).slice(0, at), value]);
      if (isProblem(next)) return;
      // Everything up to here is the same, so the scene stays where it is and only the next step is new.
      set({ session: next, index: Math.min(index + 1, next.run.snapshots.length - 1), playing: false });
    },
    follow: (picks) => { const next = open(get().program, picks); if (!isProblem(next)) set({ session: next, index: 0, playing: true }); },
    seek: (index) => set((s) => ({ index: Math.max(0, Math.min(s.session.run.snapshots.length - 1, index)), playing: false })),
    advance: () => set((s) => { const end = s.session.run.snapshots.length - 1; const index = Math.min(end, s.index + 1); return { index, playing: s.playing && index < end }; }),
    play: () => set((s) => (s.problem ? {} : { playing: true, index: s.index >= s.session.run.snapshots.length - 1 ? 0 : s.index })),
    pause: () => set({ playing: false }),
    setSpeed: (speed) => set({ speed }),
  };
});
