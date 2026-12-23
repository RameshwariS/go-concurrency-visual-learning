"use client";

import Link from "next/link";
import { lessons, parts } from "@/content/lessons";
import { isDone, nextLesson, useProgress } from "@/content/progress";
import { challenges } from "@/sandbox/challenges";
import { useSolved } from "@/sandbox/solved";
import { Gopher } from "./Gopher";
import { Tick } from "./Tick";

/** Every lesson in its part of the path, with what you have done so far. The gopher stands at the one where you go on. */
export function LessonTable({ level, traces }: { level: 2 | 3; traces: Record<string, React.ReactNode> }) {
  const progress = useProgress();
  const solved = useSolved();
  const next = nextLesson(progress);
  const started = Object.values(progress).some(Boolean);
  const Heading = `h${level}` as const;
  return parts.map((part) => (
    <section key={part.title} className="pt-7 first:pt-0">
      <Heading className="h3 pb-2.5">{part.title}</Heading>
      <ol start={part.from} className="border-b border-line">
        {lessons.slice(part.from - 1, part.to).map((l, i) => {
          const entry = progress[l.slug];
          const done = isDone(entry);
          const won = challenges.some((c) => c.lesson === l.slug && solved.includes(c.id));
          const state = done ? "Done" : entry?.seen.length ? `${entry.seen.length} of ${entry.of} watched` : l === next ? (started ? "Next" : "Start here") : "";
          return (
            <li key={l.slug} className="border-t border-line">
              <Link href={`/learn/${l.slug}/`} prefetch={false} className="group lesson-row">
                <span className="text-h3 font-bold text-mute tabular-nums">{part.from + i}</span>
                <span className="block">
                  <span className="block text-h3 font-bold decoration-2 underline-offset-4 group-hover:underline">{l.title}</span>
                  <span className="block text-note text-mute">{l.short}</span>
                </span>
                {traces[l.slug]}
                <span className="lesson-state">
                  {state && <span className="flex items-center gap-2 font-semibold max-[900px]:flex-col max-[900px]:items-end max-[900px]:gap-0">{done ? <Tick done /> : l === next && <Gopher className="-my-1 h-12 max-[900px]:my-0 max-[900px]:h-11" />}{state}</span>}
                  {won && <span className="text-meta text-mute">Challenge solved</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  ));
}
