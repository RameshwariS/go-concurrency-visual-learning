"use client";

import Link from "next/link";
import { Gopher } from "@/components/Gopher";
import { Tick } from "@/components/Tick";
import { lessons, parts } from "@/content/lessons";
import { isDone, nextLesson, useProgress } from "@/content/progress";

/** The path at a glance: every lesson, and what it's about in plain words. The recordings are on the page with all the lessons. */
export function LessonNames() {
  const progress = useProgress();
  const next = nextLesson(progress);
  const started = Object.values(progress).some(Boolean);
  return parts.map((part) => (
    <div key={part.title} className="grid gap-x-10 gap-y-1 border-t border-line py-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,9fr)]">
      <h3 className="h3 py-2">{part.title}</h3>
      <ol start={part.from} className="grid gap-x-10 sm:grid-cols-2">
        {lessons.slice(part.from - 1, part.to).map((l, i) => (
          <li key={l.slug}>
            <Link href={`/learn/${l.slug}/`} prefetch={false} className="group flex min-h-16 items-center gap-3 py-2">
              <span className="w-7 flex-none self-start text-h3 font-bold text-mute tabular-nums">{part.from + i}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-h3 font-bold decoration-2 underline-offset-4 group-hover:underline">{l.title}</span>
                <span className="block text-note text-mute">{l.short}</span>
              </span>
              {isDone(progress[l.slug]) ? <span className="flex items-center gap-2 font-semibold"><Tick done />Done</span>
                : l === next && <span className="flex items-center gap-2 font-semibold"><Gopher className="-my-2 h-12" />{started ? "Next" : "Start here"}</span>}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  ));
}
