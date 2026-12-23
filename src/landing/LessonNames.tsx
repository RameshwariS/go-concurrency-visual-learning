"use client";

import Link from "next/link";
import { Tick } from "@/components/Tick";
import { lessons, parts } from "@/content/lessons";
import { isDone, useProgress } from "@/content/progress";

/** The path at a glance: only names. The recordings are on the page with all the lessons. */
export function LessonNames() {
  const progress = useProgress();
  return (
    <div className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
      {parts.map((part) => (
        <div key={part.title}>
          <h3 className="border-b border-line pb-2 text-ui font-semibold text-mute">{part.title}</h3>
          <ol start={part.from} className="pt-1">
            {lessons.slice(part.from - 1, part.to).map((l, i) => (
              <li key={l.slug}>
                <Link href={`/learn/${l.slug}/`} prefetch={false} className="group flex min-h-11 items-center gap-3 text-[17px] font-bold">
                  <span className="w-5 flex-none text-mute tabular-nums">{part.from + i}</span>
                  <span className="decoration-2 underline-offset-4 group-hover:underline">{l.title}</span>
                  {isDone(progress[l.slug]) && <><Tick done /><span className="sr-only">Done</span></>}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
