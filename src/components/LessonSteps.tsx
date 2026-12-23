"use client";

import Link from "next/link";
import { lessons } from "@/content/lessons";
import { isDone, useProgress } from "@/content/progress";

/** One cell per lesson. The filled one is this lesson, and a bar under the number means done. */
export function LessonSteps({ slug }: { slug: string }) {
  const progress = useProgress();
  return (
    <nav aria-label="All lessons" className="hidden lg:block">
      <ol className="flex">
        {lessons.map((l, i) => {
          const done = isDone(progress[l.slug]);
          return (
            <li key={l.slug}>
              <Link href={`/learn/${l.slug}/`} prefetch={false} title={l.title} aria-current={l.slug === slug ? "page" : undefined} aria-label={`Lesson ${i + 1}, ${l.title}${done ? ", done" : ""}`} className="group flex h-11 items-center px-px">
                <span className={`grid h-7 w-[30px] place-items-center border-b-3 pt-[3px] text-meta font-semibold tabular-nums group-hover:text-ink group-aria-[current]:bg-ink group-aria-[current]:text-bg ${done ? "border-mute text-ink" : "border-line text-mute"}`}>{i + 1}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
