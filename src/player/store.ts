import { createStore } from "zustand/vanilla";
import type { Scenario } from "@/scenarios/types";
import { defaults, loadSession, type Session } from "./session";

export interface Answer {
  /** Option index, or null when skipped. */
  picked: number | null;
  /** True once the rest of the timeline is uncovered. */
  open: boolean;
}

export interface PlayerState {
  session: Session;
  index: number;
  playing: boolean;
  /** True while a question covers the controls. */
  asking: boolean;
  speed: number;
  answers: Record<string, Answer>;
  setParam: (id: string, value: string) => void;
  setRun: (key: string) => void;
  setSpeed: (speed: number) => void;
  /** Moves to a step and pauses. Going past an unanswered question opens it instead. */
  seek: (index: number) => void;
  /** Moves one step without pausing. Called by the playback timer. */
  advance: () => void;
  play: () => void;
  pause: () => void;
  answer: (option: number) => void;
  /** Uncovers the timeline and plays from the question. */
  reveal: () => void;
}

export const answerOf = (s: Pick<PlayerState, "session" | "answers">) => (s.session.question ? s.answers[s.session.question.id] : undefined);
/** The furthest step the learner may see. */
export const reach = (s: Pick<PlayerState, "session" | "answers">) =>
  s.session.question && !answerOf(s)?.open ? s.session.gate : s.session.run.snapshots.length - 1;
const blockedAt = (s: PlayerState, index: number) => index > reach(s) && reach(s) === s.session.gate;

export const createPlayer = (scenario: Scenario) =>
  createStore<PlayerState>()((set, get) => {
    /** Opens a program at its question if that is still unanswered, otherwise at the start. */
    const load = (session: Session) => {
      const open = !session.question || get().answers[session.question.id]?.open;
      set({ session, index: open ? 0 : session.gate, asking: !open, playing: false });
    };
    return {
      session: loadSession(scenario, defaults(scenario)),
      index: 0,
      playing: false,
      asking: false,
      speed: 1,
      answers: {},
      setParam: (id, value) => { const { session } = get(); load(loadSession(scenario, { ...session.params, [id]: value }, session.runKey)); },
      setRun: (key) => load(loadSession(scenario, get().session.params, key)),
      setSpeed: (speed) => set({ speed }),
      seek: (index) => set((s) => ({ index: Math.max(0, Math.min(reach(s), index)), asking: blockedAt(s, index), playing: false })),
      advance: () => set((s) => {
        if (blockedAt(s, s.index + 1)) return { asking: true, playing: false };
        const end = s.session.run.snapshots.length - 1;
        const index = Math.min(end, s.index + 1);
        return { index, playing: s.playing && index < end };
      }),
      play: () => set((s) => {
        if (s.asking) return {};
        if (blockedAt(s, s.index + 1)) return { asking: true };
        const atEnd = s.index >= s.session.run.snapshots.length - 1;
        return { playing: true, index: atEnd ? 0 : s.index };
      }),
      pause: () => set({ playing: false }),
      answer: (picked) => set((s) => (s.session.question ? { answers: { ...s.answers, [s.session.question.id]: { picked, open: false } } } : {})),
      reveal: () => set((s) => {
        const q = s.session.question;
        return q ? { answers: { ...s.answers, [q.id]: { picked: answerOf(s)?.picked ?? null, open: true } }, asking: false, playing: true } : {};
      }),
    };
  });
