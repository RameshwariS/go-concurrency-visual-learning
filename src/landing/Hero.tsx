"use client";

import { useEffect, useRef, useState } from "react";
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { Gopher } from "@/components/Gopher";
import type { CodeLines } from "@/components/highlight";
import { Caption, CaptionRoom } from "@/player/Caption";
import { CodePanel } from "@/player/CodePanel";
import { moodOf } from "@/player/mood";
import { heights, type Session } from "@/player/session";
import { Stage } from "@/player/Stage";
import { Trace } from "@/player/Trace";
import { Output, Transport } from "@/player/Transport";
import { usePlayback } from "@/player/usePlayback";
import { featured } from "./featured";

/** Without the rules, so the scenes keep moving. */
const brisk = (session: Session): Session => ({ ...session, whys: session.whys.map(() => "") });
const scenes = featured().map(({ name, session }) => ({ name, session: brisk(session) }));
const size = heights(scenes.map((s) => s.session));

interface HeroState { scene: number; index: number; playing: boolean; speed: number; session: (typeof scenes)[number]["session"]; open: (scene: number) => void; setSpeed: (speed: number) => void; seek: (i: number) => void; advance: () => void; play: () => void; pause: () => void }
const createHero = () => createStore<HeroState>()((set) => ({
  scene: 0, index: 0, playing: false, speed: 1, session: scenes[0].session,
  open: (scene) => set({ scene, index: 0, session: scenes[scene].session, playing: true }),
  setSpeed: (speed) => set({ speed }),
  seek: (index) => set((s) => ({ index: Math.max(0, Math.min(s.session.run.snapshots.length - 1, index)), playing: false })),
  // After the last step, the next scene begins.
  advance: () => set((s) => {
    if (s.index < s.session.run.snapshots.length - 1) return { index: s.index + 1 };
    const scene = (s.scene + 1) % scenes.length;
    return { scene, index: 0, session: scenes[scene].session };
  }),
  play: () => set((s) => ({ playing: true, index: s.index === s.session.run.snapshots.length - 1 ? 0 : s.index })),
  pause: () => set({ playing: false }),
}));

export function Hero({ code }: { /** The program of each scene, colored at build time. */ code: CodeLines[] }) {
  const [store] = useState(createHero);
  const s = useStore(store);
  const { scene, index, playing, session, speed } = s;
  const { snapshots } = session.run;
  const snap = snapshots[index];
  const box = useRef<HTMLDivElement>(null);
  usePlayback(store, s);

  // Runs by itself while it can be seen, unless the reader asked for less motion or paused it.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { store.getState().seek(scenes[0].session.run.snapshots.length - 1); return; }
    let waiting = true;
    const observer = new IntersectionObserver(([entry]) => {
      const { playing, play, pause } = store.getState();
      if (entry.isIntersecting && waiting) { waiting = false; play(); }
      else if (!entry.isIntersecting && playing) { waiting = true; pause(); }
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [store]);

  const toggle = () => (playing ? s.pause() : s.play());
  return (
    <>
      <div className="onlooker">
        <p className="pb-1.5 text-right text-meta text-mute lg:max-[1439px]:hidden">The gopher shows how{" "}<br />the program is doing.</p>
        <Gopher mood={moodOf(session.run, snap)} peek className="" />
      </div>
      <div className="player hero-figure" role="group" aria-label="Three short programs">
        <div className="player-grid">
          <div className="flex border-b border-line [grid-area:bar]" role="group" aria-label="Programs">
            {scenes.map(({ name }, i) => (
              <button key={name} type="button" aria-pressed={i === scene} onClick={() => s.open(i)} className="min-h-12 border-b-3 border-transparent px-5 pt-[3px] font-bold whitespace-nowrap text-mute hover:text-ink aria-pressed:border-ink aria-pressed:text-ink @max-[560px]:flex-1 @max-[560px]:px-2">{name}</button>
            ))}
          </div>

          <div ref={box} className="player-stage" style={{ "--wide": `${size.tight}px`, "--tight": `${size.tight}px` } as React.CSSProperties}>
            <Stage session={{ ...session, params: { scene: String(scene) } }} snap={snap} speed={speed} tall={size.tight} />
          </div>

          <div className="player-say">
            <CaptionRoom texts={size.texts} />
            <Caption session={session} snap={snap} />
          </div>

          <Transport name="hero" playing={playing} waiting={false} index={index} count={snapshots.length} speed={speed} onStep={(by) => s.seek(index + by)} onToggle={toggle} onSpeed={s.setSpeed} />
          <Trace session={session} size={size} index={index} last={snapshots.length - 1} speed={speed} playing={playing} onSeek={s.seek} onToggle={toggle} />

          <div className="player-side">
            <CodePanel key={scene} lines={code[scene]} rows={Math.max(...code.map((c) => c.length))} session={session} snap={snap} />
            <Output session={session} snap={snap} />
          </div>
        </div>
      </div>
    </>
  );
}
