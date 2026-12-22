import { useEffect } from "react";
import type { StoreApi } from "zustand";
import { dwell } from "./narrate";

interface Playable { playing: boolean; index: number; speed: number; session: { says: string[]; whys?: string[] }; advance: () => void; pause: () => void }

/** Only one player on a page runs at a time. */
let running: { getState: () => { pause: () => void } } | null = null;

/** Moves to the next step once the sentence on screen has had time to be read. */
export function usePlayback<T extends Playable>(store: StoreApi<T>, { playing, index, speed, session }: T) {
  useEffect(() => {
    if (!playing) return;
    if (running !== store) running?.getState().pause();
    running = store;
    const timer = setTimeout(() => store.getState().advance(), dwell(session, index) / speed);
    return () => clearTimeout(timer);
  }, [playing, index, speed, session, store]);
}
