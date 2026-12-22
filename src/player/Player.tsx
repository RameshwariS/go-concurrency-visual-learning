"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useStore } from "zustand";
import type { CodeLines } from "@/components/highlight";
import { useLesson } from "@/components/LessonScope";
import { scenarios, type ScenarioId } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";
import { Caption, CaptionRoom } from "./Caption";
import { Choices } from "./Choices";
import { CodePanel } from "./CodePanel";
import { Rich } from "./Rich";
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
  const why = useId();
  const lesson = useLesson();
  const atEnd = index === snapshots.length - 1;
  useEffect(() => lesson?.join(id), [lesson, id]);
  useEffect(() => { if (atEnd) lesson?.finish(id); }, [lesson, id, atEnd]);

  usePlayback(store, s);

  const settings = scenario.controls.length + (scenario.runs ? 1 : 0);
  /** Two settings share a row only when all of their labels fit. */
  const beside = settings > 1 && [...scenario.controls.map((c) => c.options), scenario.runs?.options ?? []].every((o) => o.reduce((sum, x) => sum + x.label.length * 8 + 22, 0) < 190);
  const toggle = () => (playing ? s.pause() : s.play());
  const picked = answer && answer.picked !== null ? question?.options[answer.picked] : undefined;
  // The answer that had focus is gone, so keyboard users continue from the button that replaced it.
  useEffect(() => { if (picked) watchButton.current?.focus(); }, [picked]);
  const reveal = () => { s.reveal(); playButton.current?.focus(); };
  const skip = <button type="button" onClick={reveal} className="min-h-8 text-[15px] font-medium underline underline-offset-3 hover:text-chan">Skip and show me</button>;

  return (
    <div
      className="player overflow-clip rounded-[14px] border border-line bg-bg" role="group" aria-label={`Simulation: ${scenario.title}`}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === "ArrowRight") s.seek(index + 1);
        else if (e.key === "ArrowLeft") s.seek(index - 1);
        else return;
        e.preventDefault();
      }}
    >
      <div className="player-grid">
        <div className="flex flex-wrap items-baseline justify-between gap-x-5 border-b border-line px-5 py-3 [grid-area:bar] @max-[900px]:px-4">
          <h3 className="font-display text-[18px] leading-snug font-semibold">{scenario.title}</h3>
          <p className="flex flex-wrap gap-x-4 text-[14px] text-mute">
            <span>Simulated, not a real Go run</span>
            <a href={sandboxLink(session)} className="font-medium underline decoration-line underline-offset-4 hover:text-ink">Edit in the sandbox</a>
          </p>
        </div>

        <div className="player-stage bg-stage [grid-area:stage]" data-tall={size.tight > 330 || undefined} style={{ "--wide": `${size.wide}px`, "--tight": `${size.tight}px` } as React.CSSProperties}>
          <Stage session={session} snap={snap} speed={speed} tall={size.wide} />
        </div>

        <div className="player-say grid grid-cols-[minmax(0,1fr)] items-start bg-stage px-7 pt-1 pb-5 *:[grid-area:1/1] [grid-area:say] @max-[900px]:px-[18px]">
          <CaptionRoom texts={size.texts} />
          <div aria-live="polite"><Caption session={session} snap={snap} /></div>
        </div>

        <p className="sr-only" aria-live="polite">{asking && question ? question.ask.replaceAll("`", "") : ""}</p>
        {asking && question && (
          <div role="group" aria-label="What happens next?" className="player-ask z-3 flex flex-col justify-center gap-3 bg-raise px-6 py-4 @max-[900px]:px-[18px]">
            {picked ? (
              <div className="flex items-center justify-between gap-x-8 gap-y-4 @max-[560px]:flex-col @max-[560px]:items-start">
                <div id={why}>
                  <p className="font-display text-[20px] leading-tight font-semibold">{picked.correct ? "Correct" : "Not quite"}</p>
                  <p className="mt-1.5 max-w-[60ch] leading-[1.45] text-pretty"><Rich>{picked.why}</Rich></p>
                </div>
                <div className="flex-none">
                  <button ref={watchButton} type="button" aria-describedby={why} onClick={reveal} className="min-h-[46px] rounded-[9px] bg-go px-5 font-semibold text-go-ink hover:brightness-110">Watch it happen</button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-x-6">
                  <p className="font-display text-[18px] leading-[1.3] font-semibold text-pretty"><Rich>{question.ask}</Rich></p>
                  <div className="-mt-1 flex-none @max-[560px]:hidden">{skip}</div>
                </div>
                <div className="grid grid-cols-3 gap-2 @max-[560px]:grid-cols-1">
                  {question.options.map((o, i) => (
                    <button key={o.text} type="button" onClick={() => s.answer(i)} className="min-h-[46px] rounded-[9px] border border-line bg-bg px-3.5 py-2 text-left text-[15px] leading-tight font-medium hover:border-chan">{o.text}</button>
                  ))}
                </div>
                <div className="@min-[561px]:hidden">{skip}</div>
              </>
            )}
          </div>
        )}

        <Trace session={session} rows={size.rows} index={index} last={reach(s)} speed={speed} playing={playing} onSeek={s.seek} onToggle={toggle} />

        <Transport name={id} playing={playing} waiting={asking} atStart={index === 0} atEnd={atEnd} speed={speed} onStep={(by) => s.seek(index + by)} onToggle={toggle} onSpeed={s.setSpeed} playRef={playButton} />

        <div className="flex flex-col border-r border-line [grid-area:code] @max-[900px]:border-t @max-[900px]:border-r-0">
          <CodePanel lines={code[paramKey(session.params)]} rows={Math.max(...Object.values(code).map((lines) => lines.length))} scrolls={Object.values(code).flat().some((line) => line.reduce((n, [t]) => n + t.replaceAll("\t", "   ").length, 0) > 44)} session={session} snap={snap} />
          <Output session={session} snap={snap} />
          {settings > 0 && (
            <div className={`grid gap-3 border-t border-line px-5 pt-3.5 pb-4 text-[14px] @max-[900px]:px-4 ${beside ? "grid-cols-2" : ""}`}>
              {scenario.controls.map((c) => <Choices key={c.id} name={`${id}-${c.id}`} legend={c.legend} options={c.options} value={session.params[c.id]} onChange={(v) => s.setParam(c.id, v)} />)}
              {scenario.runs && session.runs.length === 1 && <div><p className="mb-1.5 text-mute">{scenario.runs.legend}</p><p className="flex min-h-11 items-center font-medium">{session.runs[0].label}</p></div>}
              {scenario.runs && session.runs.length > 1 && <Choices name={`${id}-run`} legend={scenario.runs.legend} options={session.runs.map((r) => ({ value: r.key, label: r.label }))} value={session.runKey} onChange={s.setRun} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
