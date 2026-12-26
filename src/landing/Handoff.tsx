"use client";

import { useEffect, useRef, useState } from "react";
import { Carrot } from "@/components/Carrot";
import { Gopher, type Mood } from "@/components/Gopher";
import { Rich } from "@/player/Rich";
import { hue, Mark } from "@/player/shapes";
import { after, ERROR, everything, LINE, next, pace, say, stateOf, type Round, type State, type Who } from "./handoff";

const START: Round = { alone: false, order: [], beat: 0 };
const COLOR: Record<Who, number> = { main: 0, worker: 1 };
const MOOD: Record<State, Mood> = { ready: "calm", running: "calm", waiting: "waiting", handing: "calm", finished: "happy", stuck: "stuck" };
const WORDS: Record<State, string> = { ready: "can run", running: "running", waiting: "waiting", handing: "running", finished: "finished", stuck: "stuck" };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A sorting rack with capsules in it, so the room looks like a post office. */
const Rack = () => (
  <svg className="rack" viewBox="0 0 124 100">
    <path className="wood" d="M0 4a4 4 0 0 1 4-4h116a4 4 0 0 1 4 4v96h-8v-12H8v12H0z" />
    {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} className="hole" x={8 + (i % 3) * 37} y={8 + Math.floor(i / 3) * 38} width="34" height="34" rx="3" />)}
    {[0, 2, 4].map((i) => <g key={i} transform={`translate(${11 + (i % 3) * 37} ${24 + Math.floor(i / 3) * 38})`}><rect className="paper" width="28" height="16" rx="8" /><path className="brass" d="M7 0v16a8 8 0 0 1 0-16zM21 0v16a8 8 0 0 0 0-16z" /></g>)}
  </svg>
);

/** Two gophers stand for two goroutines, and a carrot for the value. The visitor decides who runs first, and sees who has to wait. */
export function Handoff() {
  const [round, setRound] = useState(START);
  const [seen, setSeen] = useState<Who[]>([]);
  const [first, setFirst] = useState<Who>();
  const scene = useRef<HTMLDivElement>(null);
  const over = round.beat === 3;
  const then = after(round, seen);

  // Sending the second gopher while the first still walks doesn't start the wait again.
  const { beat, after: ms = 0 } = next(round) ?? {};
  useEffect(() => {
    if (beat === undefined) return;
    const timer = setTimeout(() => setRound((r) => ({ ...r, beat })), calm() && ms !== pace.nap ? 0 : ms);
    return () => clearTimeout(timer);
  }, [beat, ms]);

  // Blinking runs from a timer, because an endless animation would keep the page busy.
  useEffect(() => {
    if (calm()) return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      for (const eye of scene.current!.querySelectorAll('[data-mood="calm"] .eye')) eye.animate([{}, { transform: "scaleY(0.08)" }, {}], 170);
    }, 3400);
    return () => clearInterval(timer);
  }, []);

  const canRun = (who: Who) => stateOf(round, who) === "ready" && !(round.alone && who === "worker");
  const send = (who: Who) => {
    if (!canRun(who)) return;
    if (!round.order.length && !seen.includes(who)) setSeen([...seen, who]);
    setRound({ ...round, order: [...round.order, who] });
  };
  const again = () => {
    if (round.alone) setSeen([]);
    setFirst(then.first);
    setRound({ ...START, alone: then.alone });
  };

  const actor = (who: Who) => {
    const state = stateOf(round, who);
    return (
      <div className="actor" data-who={who} data-away={state !== "ready" || undefined} data-state={state} data-gone={(round.alone && who === "worker") || undefined} style={hue(COLOR[who])} onClick={() => send(who)}>
        <div className="waddle"><Gopher mood={MOOD[state]} scarf hold={who === (over ? "main" : "worker") && !round.alone} look={who === "main" ? [4, 0] : [-4, 0]} className="h-full" /></div>
      </div>
    );
  };
  const side = (who: Who) => {
    const state = stateOf(round, who);
    return (
      <div className="handoff-side" data-who={who} data-gone={(round.alone && who === "worker") || undefined} style={hue(COLOR[who])}>
        <p className="flex items-center gap-2"><Mark of={COLOR[who]} /><b className="text-(--c)">{who}</b><span className="text-mute">{WORDS[state]}</span></p>
        <p className="handoff-line" data-state={state}><code>{LINE[who]}</code></p>
        <button type="button" onClick={() => send(who)} aria-disabled={!canRun(who) || undefined} className="btn btn-lane w-full">Run {who}</button>
      </div>
    );
  };

  return (
    <section className="handoff" aria-label="Two goroutines and a carrot">
      <div ref={scene} className="handoff-scene" aria-hidden="true"><div className="handoff-field">
        <div className="handoff-rooms">
          <div className="handoff-room"><svg className="clock-face" viewBox="0 0 60 60"><circle className="brass" cx="30" cy="30" r="28" /><circle className="paper" cx="30" cy="30" r="22" /><path className="hand" d="M30 17v13l9 6" /></svg></div>
          <div className="handoff-room"><Rack /></div>
        </div>
        <svg className="hoop" viewBox="0 0 34 100" data-open={(round.beat >= 2 && !round.alone) || undefined}><ellipse className="rim" cx="17" cy="42" rx="14" ry="30" /><ellipse cx="17" cy="42" rx="14" ry="30" /><text x="17" y="0" textAnchor="middle">ch</text></svg>
        {actor("main")}
        {actor("worker")}
        <div className="cargo" data-at={round.beat >= 2 && !round.alone ? "main" : stateOf(round, "worker") === "ready" ? "home" : "channel"} data-gone={round.alone || undefined} data-state={stateOf(round, over ? "main" : "worker")}><div className="waddle"><svg viewBox="0 0 48 48"><Carrot /></svg></div></div>
      </div></div>
      <div className="handoff-ground"><div className="handoff-field"><div className="handoff-desk">
        {side("main")}
        {side("worker")}
        <div className="handoff-say">
          {/* Keeps room for the longest sentence, so the page doesn't move. */}
          {everything.map((text) => <p key={text} className="invisible" aria-hidden="true"><Rich>{text}</Rich></p>)}
          <p aria-live="polite"><Rich>{say(round, first)}</Rich></p>
        </div>
        <div className="handoff-next">
          {!round.order.length && !seen.length && <p className="text-mute">Click a gopher, or use its button.</p>}
          {over && round.alone && <code className="text-meta text-fault">{ERROR}</code>}
          {over && <button type="button" onClick={again} className="btn btn-line">{then.label}</button>}
        </div>
      </div></div></div>
    </section>
  );
}
