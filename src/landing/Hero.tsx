"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import { nextLesson, useProgress } from "@/content/progress";
import { Caption } from "@/player/Caption";
import { defaults, heights, loadSession, type Session } from "@/player/session";
import { Stage } from "@/player/Stage";
import { Trace } from "@/player/Trace";
import { PlayButton } from "@/player/Transport";
import { usePlayback } from "@/player/usePlayback";
import { scenarios } from "@/scenarios";

/** Without the rules, so the scenes keep moving. */
const brisk = (session: Session): Session => ({ ...session, whys: session.whys.map(() => "") });
const scenes = [
  { name: "Handoff", session: brisk(loadSession(scenarios.handoff, defaults(scenarios.handoff), "main")) },
  { name: "Lost update", session: brisk(loadSession(scenarios.lost, {}, "lost")) },
  { name: "Deadlock", session: brisk(loadSession(scenarios["two-locks"], defaults(scenarios["two-locks"]))) },
];
const size = heights(scenes.map((s) => s.session));

interface HeroState { scene: number; index: number; playing: boolean; speed: number; session: (typeof scenes)[number]["session"]; open: (scene: number) => void; seek: (i: number) => void; advance: () => void; play: () => void; pause: () => void }
const createHero = () => createStore<HeroState>()((set) => ({
  scene: 0, index: 0, playing: false, speed: 1, session: scenes[0].session,
  open: (scene) => set({ scene, index: 0, session: scenes[scene].session, playing: true }),
  seek: (index) => set({ index, playing: false }),
  // After the last step, the next scene begins.
  advance: () => set((s) => {
    if (s.index < s.session.run.snapshots.length - 1) return { index: s.index + 1 };
    const scene = (s.scene + 1) % scenes.length;
    return { scene, index: 0, session: scenes[scene].session };
  }),
  play: () => set((s) => ({ playing: true, index: s.index === s.session.run.snapshots.length - 1 ? 0 : s.index })),
  pause: () => set({ playing: false }),
}));

export function Hero() {
  const [store] = useState(createHero);
  const s = useStore(store);
  const { scene, index, playing, session } = s;
  const snap = session.run.snapshots[index];
  const box = useRef<HTMLDivElement>(null);
  const next = nextLesson(useProgress());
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
    <div className="border-b border-line bg-stage">
      <div className="gutter hero-grid">
        <div className="[grid-area:text]">
          <h1 className="font-display text-[clamp(42px,4.4vw,64px)] leading-[1] font-semibold tracking-[-0.022em] text-balance">See what your goroutines are waiting for</h1>
          <p className="mt-5 max-w-[40ch] text-[clamp(18px,1.5vw,20px)] leading-[1.5] text-mute text-pretty">A Go program can do many things at once, and that’s hard to picture. So here you can watch it. Twelve lessons for beginners, one step at a time.</p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href={next ? `/learn/${next.slug}/` : "/learn/"} className="flex min-h-12 items-center rounded-[9px] bg-go px-5 font-semibold text-go-ink hover:brightness-110">{!next ? "Look back at the lessons" : next.slug === "goroutines" ? "Start with goroutines" : `Continue with ${next.title}`}</Link>
            <Link href="/sandbox/" className="flex min-h-12 items-center font-semibold underline underline-offset-4 hover:text-chan">Open the sandbox</Link>
          </div>
        </div>

        <div ref={box} className="hero-stage [grid-area:stage]" style={{ "--wide": `${size.wide}px`, "--tight": `${size.tight}px` } as React.CSSProperties}>
          <Stage session={{ ...session, params: { scene: String(scene) } }} snap={snap} speed={1} tall={size.wide} />
        </div>

        <div className="flex items-center sm:gap-x-1 [grid-area:pick]" role="group" aria-label="Scenes">
          <PlayButton playing={playing} onClick={toggle} className="mr-2 size-12 sm:mr-3" />
          {scenes.map(({ name, session: { run } }, i) => (
            <button key={name} type="button" aria-pressed={i === scene} onClick={() => s.open(i)} className="group min-h-12 px-2 text-[15px] whitespace-nowrap sm:px-2.5 font-semibold text-mute hover:text-ink aria-pressed:text-ink">
              {name}
              <span className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-line" aria-hidden="true"><i className="block h-full origin-left bg-go transition-transform duration-300" style={{ transform: `scaleX(${i === scene ? (index + 1) / run.snapshots.length : 0})` }} /></span>
            </button>
          ))}
        </div>

        <div className="hero-say [grid-area:say]">
          <Caption session={session} snap={snap} />
        </div>

        <div className="hero-trace [grid-area:trace]">
          <Trace session={session} rows={size.rows} index={index} last={session.run.snapshots.length - 1} speed={1} playing={playing} onSeek={s.seek} onToggle={toggle} />
        </div>
      </div>
    </div>
  );
}
