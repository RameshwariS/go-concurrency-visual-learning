"use client";

import Link from "next/link";
import { lessons } from "@/content/lessons";
import { isDone, useProgress } from "@/content/progress";

/** One bar per lesson. Solid means done, and the wide one is this lesson. */
export function LessonSteps({ slug }: { slug: string }) {
  const progress = useProgress();
  const at = lessons.findIndex((l) => l.slug === slug);
  return (
    <div className="hidden items-center text-mute sm:flex">
      <ol className="hidden md:flex">
        {lessons.map((l, i) => {
          const done = isDone(progress[l.slug]);
          return (
            <li key={l.slug}>
              <Link href={`/learn/${l.slug}/`} prefetch={false} title={l.title} aria-current={i === at ? "page" : undefined} aria-label={`Lesson ${i + 1}, ${l.title}${done ? ", done" : ""}`} className="group flex h-11 items-center px-[2px]">
                <i className={`h-1.5 rounded-full group-hover:bg-chan ${i === at ? "w-9 bg-go" : `w-5 ${done ? "bg-mute" : "bg-line"}`}`} />
              </Link>
            </li>
          );
        })}
      </ol>
      <span className="text-[14px] md:ml-3">{at + 1} of {lessons.length}</span>
    </div>
  );
}
