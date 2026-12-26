"use client";

import Link from "next/link";
import { useState } from "react";
import { Facade } from "./Facade";
import { Gopher } from "./Gopher";
import { lessons } from "@/content/lessons";
import { clearProgress, isDone, nextLesson, useProgress } from "@/content/progress";

/** Where to go on, and how much of the path is done. */
export function PathProgress() {
  const progress = useProgress();
  const next = nextLesson(progress);
  const done = lessons.filter((l) => isDone(progress[l.slug])).length;
  const started = Object.values(progress).some(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <Facade done={lessons.map((l) => isDone(progress[l.slug]))} />
      <Link href={next ? `/learn/${next.slug}/` : "/sandbox/"} className="btn btn-solid">
        {next ? `${started ? "Continue with" : "Start with"} ${next.title}` : "Write your own in the sandbox"}
      </Link>
      {done === lessons.length && <Gopher mood="happy" carrot className="-my-2 h-16" />}
      <p className="text-mute" aria-live="polite">{done === lessons.length ? "You’ve done all 12 lessons." : done ? `${done} of ${lessons.length} done` : "Your progress is saved in this browser."}</p>
      {started && <Clear />}
    </div>
  );
}

/** Asks once more, because this can't be undone. */
function Clear() {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" onClick={() => setSure(true)} className="link min-h-11 text-mute">Clear progress</button>;
  return (
    <span role="group" aria-label="Clear progress" className="flex items-center gap-4">
      <span>Clear all progress?</span>
      <button type="button" autoFocus onClick={() => { clearProgress(); setSure(false); }} className="link min-h-11">Clear it</button>
      <button type="button" onClick={() => setSure(false)} className="link min-h-11">Keep it</button>
    </span>
  );
}
