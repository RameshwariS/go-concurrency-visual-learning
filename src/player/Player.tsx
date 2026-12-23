"use client";

import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import type { CodeLines } from "@/components/highlight";
import { useLesson } from "@/components/LessonScope";
import { scenarios, type ScenarioId } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";
import { Ask, AskRoom } from "./Ask";
import { Caption, CaptionRoom } from "./Caption";
import { Choices } from "./Choices";
import { CodePanel } from "./CodePanel";
import { sandboxLink } from "@/sandbox/link";
import { paramKey, type Size } from "./session";
import { Stage } from "./Stage";
import { answerOf, createPlayer, reach } from "./store";
import { Trace } from "./Trace";
import { Output, Transport } from "./Transport";
import { usePlayback } from "./usePlayback";

export function Player({ id, code, size }: { id: ScenarioId; code: Record<string, CodeLines>; size: Size }) {
  const scenario: Scenario = scenarios[id];
  const [store] = useState(() => createPlayer(scenario));
  const s = useStore(store);
  const { session, index, playing, speed, asking } = s;
  const { snapshots } = session.run;
  const snap = snapshots[index];
  const answer = answerOf(s);
  const question = session.question;
  const playButton = useRef<HTMLButtonElement>(null);
  const watchButton = useRef<HTMLButtonElement>(null);
  const lesson = useLesson();
  const atEnd = index === snapshots.length - 1;
  useEffect(() => lesson?.join(id), [lesson, id]);
  useEffect(() => { if (atEnd) lesson?.finish(id); }, [lesson, id, atEnd]);

  usePlayback(store, s);

  const settings = scenario.controls.length + (scenario.runs ? 1 : 0);
  // Short options share a row where they fit. Long ones always get their own, so the page stays still when they change.
  const short = [...scenario.controls.map((c) => c.options), scenario.runs?.options ?? []].every((o) => o.reduce((sum, x) => sum + x.label.length * 8 + 22, 0) < 190);
  const toggle = () => (playing ? s.pause() : s.play());
  const picked = answer && answer.picked !== null ? question?.options[answer.picked] : undefined;
  // The answer that had focus is gone, so keyboard users continue from the button that replaced it.
  useEffect(() => { if (picked) watchButton.current?.focus(); }, [picked]);
  const reveal = () => { s.reveal(); playButton.current?.focus(); };

  return (
    <div
      className="player" role="group" aria-label={`Simulation: ${scenario.title}`}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === "ArrowRight") s.seek(index + 1);
        else if (e.key === "ArrowLeft") s.seek(index - 1);
        else return;
        e.preventDefault();
      }}
    >
      <div className="player-grid">
        <div className="player-bar">
          <h3 className="h3">{scenario.title}</h3>
          <p className="flex flex-wrap items-baseline gap-x-5 text-meta text-mute">
            <span>Simulated, not a real Go run</span>
            <a href={sandboxLink(session)} className="link text-ink">Edit in the sandbox</a>
          </p>
        </div>

        <div className="player-stage" data-tall={size.tight > 330 || undefined} style={{ "--wide": `${size.wide}px`, "--tight": `${size.tight}px` } as React.CSSProperties}>
          <Stage session={session} snap={snap} speed={speed} tall={size.wide} />
        </div>

        <div className="player-say">
          <CaptionRoom texts={size.texts} />
          <div aria-live="polite"><Caption session={session} snap={snap} /></div>
        </div>

        <p className="sr-only" aria-live="polite">{asking && question ? question.ask.replaceAll("`", "") : ""}</p>
        <AskRoom asks={size.asks} />
        {asking && question && <Ask question={question} picked={picked} onAnswer={s.answer} onReveal={reveal} watchRef={watchButton} />}

        <Transport name={id} playing={playing} waiting={asking} index={index} count={snapshots.length} speed={speed} onStep={(by) => s.seek(index + by)} onToggle={toggle} onSpeed={s.setSpeed} playRef={playButton} />

        <Trace session={session} size={size} index={index} last={reach(s)} speed={speed} playing={playing} onSeek={s.seek} onToggle={toggle} />

        <div className="player-side">
          <CodePanel lines={code[paramKey(session.params)]} rows={Math.max(...Object.values(code).map((lines) => lines.length))} scrolls={Object.values(code).flat().some((line) => line.reduce((n, [t]) => n + t.replaceAll("\t", "   ").length, 0) > 28)} session={session} snap={snap} />
          <Output session={session} snap={snap} />
          {settings > 0 && (
            <div className={`flex flex-wrap gap-3 border-t border-line px-5 pt-3 pb-4 @max-[900px]:px-4 ${short ? "*:flex-auto" : "*:w-full"}`}>
              {scenario.controls.map((c) => <Choices key={c.id} name={`${id}-${c.id}`} legend={c.legend} options={c.options} value={session.params[c.id]} onChange={(v) => s.setParam(c.id, v)} />)}
              {scenario.runs && session.runs.length === 1 && <div><p className="pb-1.5 text-meta text-mute">{scenario.runs.legend}</p><p className="flex min-h-10 items-center font-semibold">{session.runs[0].label}</p></div>}
              {scenario.runs && session.runs.length > 1 && <Choices name={`${id}-run`} legend={scenario.runs.legend} options={session.runs.map((r) => ({ value: r.key, label: r.label }))} value={session.runKey} onChange={s.setRun} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
