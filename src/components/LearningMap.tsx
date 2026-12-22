"use client";

import Link from "next/link";
import { useState } from "react";
import { lessons, parts } from "@/content/lessons";
import { clearProgress, isDone, nextLesson, useProgress } from "@/content/progress";
import { hue, SHAPES } from "@/player/shapes";

/** The path, drawn like the scenes in the lessons: you are the main lane, and each part branches off it. */
export function LearningMap() {
  const progress = useProgress();
  const next = nextLesson(progress);
  const done = lessons.filter((l) => isDone(progress[l.slug])).length;
  const started = Object.values(progress).some(Boolean);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pb-9">
        <Link href={next ? `/learn/${next.slug}/` : "/sandbox/"} className="flex min-h-12 items-center rounded-[9px] bg-go px-5 font-semibold text-go-ink hover:brightness-110">
          {next ? `${started ? "Continue with" : "Start with"} ${next.title}` : "Write your own in the sandbox"}
        </Link>
        <p className="text-mute" aria-live="polite">{done === lessons.length ? "You’ve done all 12 lessons." : done ? `${done} of ${lessons.length} done` : "Your progress is saved in this browser."}</p>
        {started && <Clear />}
      </div>
      <div className="map" style={hue(0)}>
        <p className="pill-tag w-fit"><Shape of={0} />You</p>
        <ol>
          {parts.map((part, k) => (
            <li key={part.title} className="map-part">
              <div className="map-head"><h2 className="font-display text-[clamp(22px,2vw,27px)] leading-tight font-semibold tracking-[-0.01em]">{part.title}</h2></div>
              <ol className="map-lane" start={part.from} style={hue(k + 1)}>
                {lessons.slice(part.from - 1, part.to).map((l, i) => {
                  const entry = progress[l.slug];
                  const ok = isDone(entry);
                  const here = l === next;
                  return (
                    <li key={l.slug} data-done={ok || undefined}>
                      <Link href={`/learn/${l.slug}/`} prefetch={false} className="group map-stop">
                        <span className="map-mark">{here ? <span className="pill-tag"><Shape of={k + 1} />{started ? "Next" : "Start here"}</span> : <Shape of={k + 1} open={!ok} />}</span>
                        <span className="block">
                          <span className="block font-display text-[21px] leading-[1.15] font-semibold decoration-(--c) decoration-2 underline-offset-4 group-hover:underline">{part.from + i}. {l.title}</span>
                          <span className="mt-1.5 block max-w-[30ch] leading-snug text-mute text-pretty">{l.short}</span>
                          {(ok || !!entry?.seen.length) && <span className="mt-1.5 block text-[15px] font-semibold text-(--c)">{ok ? "Done" : `${entry!.seen.length} of ${entry!.of} watched`}</span>}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

function Shape({ of, open }: { of: number; open?: boolean }) {
  return <svg viewBox="-8 -8 16 16" className="size-[1em] flex-none" aria-hidden="true"><path d={SHAPES[of]} fill={open ? "var(--color-bg)" : "currentColor"} stroke="currentColor" strokeWidth={open ? 2 : 0} /></svg>;
}

/** Asks once more, because this can't be undone. */
function Clear() {
  const [sure, setSure] = useState(false);
  const button = "min-h-11 text-[15px] font-medium underline decoration-line underline-offset-4 hover:text-ink";
  if (!sure) return <button type="button" onClick={() => setSure(true)} className={`${button} text-mute`}>Clear progress</button>;
  return (
    <span role="group" aria-label="Clear progress" className="flex items-center gap-4 text-[15px]">
      <span>Clear all progress?</span>
      <button type="button" autoFocus onClick={() => { clearProgress(); setSure(false); }} className={button}>Clear it</button>
      <button type="button" onClick={() => setSure(false)} className={button}>Keep it</button>
    </span>
  );
}
