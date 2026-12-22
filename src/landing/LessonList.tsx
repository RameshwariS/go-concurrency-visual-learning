"use client";

import Link from "next/link";
import { lessons, parts } from "@/content/lessons";
import { isDone, useProgress } from "@/content/progress";

/** The whole path as a table of contents. */
export function LessonList() {
  const progress = useProgress();
  return parts.map((part) => (
    <div key={part.title} className="grid gap-x-10 border-t border-line py-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <h3 className="pt-2 pb-1 text-[17px] text-mute">{part.title}</h3>
      <ol start={part.from}>
        {lessons.slice(part.from - 1, part.to).map((l) => (
          <li key={l.slug}>
            <Link href={`/learn/${l.slug}/`} prefetch={false} className="group flex min-h-12 items-baseline gap-x-5 py-1.5 max-sm:flex-col max-sm:py-2">
              <span className="font-display text-[clamp(22px,2.1vw,28px)] leading-tight font-semibold tracking-[-0.01em] decoration-go decoration-2 underline-offset-5 group-hover:underline">{l.title}</span>
              <span className="text-mute">{l.short}</span>
              {isDone(progress[l.slug]) && <span className="text-[15px] font-semibold sm:ml-auto">Done</span>}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  ));
}
