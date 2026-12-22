"use client";

import Link from "next/link";
import { lessons } from "@/content/lessons";
import { isDone, mark, useProgress } from "@/content/progress";

/** The end of a lesson: how far you got, and where to go next. */
export function LessonEnd({ slug }: { slug: string }) {
  const progress = useProgress();
  const entry = progress[slug];
  const done = isDone(entry);
  const at = lessons.findIndex((l) => l.slug === slug);
  const [before, next] = [lessons[at - 1], lessons[at + 1]];
  return (
    <nav aria-label="Lessons" className="mt-4 mb-14 grid gap-x-10 gap-y-7 border-t border-line pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <div>
        <p className="font-display text-[20px] font-semibold" aria-live="polite">{done ? "You’ve done this lesson" : entry?.seen.length ? `${entry.seen.length} of ${entry.of} simulations watched` : "Not finished yet"}</p>
        <p className="mt-1 max-w-[38ch] text-[15px] text-mute text-pretty">{done ? "It’s ticked off on your path." : "Watch every simulation to the end, or tick the lesson off yourself."}</p>
        <button type="button" onClick={() => mark(slug, !done)} className="mt-3 min-h-11 rounded-[9px] border border-line px-4 text-[15px] font-semibold hover:border-chan">{done ? "Mark as not done" : "Mark as done"}</button>
      </div>
      <div className="flex flex-col items-start gap-5">
        {next ? (
          <Link href={`/learn/${next.slug}/`} className="group block">
            <span className="text-[15px] text-mute">Next, lesson {at + 2}</span>
            <span className="mt-0.5 block font-display text-[clamp(28px,3.2vw,44px)] leading-[1.08] font-semibold tracking-[-0.012em] decoration-go decoration-3 underline-offset-6 group-hover:underline">{next.title}</span>
            <span className="mt-1.5 block text-[18px] text-mute">{next.short}</span>
          </Link>
        ) : (
          <Link href="/sandbox/" className="group block">
            <span className="text-[15px] text-mute">That was the last lesson</span>
            <span className="mt-0.5 block font-display text-[clamp(28px,3.2vw,44px)] leading-[1.08] font-semibold tracking-[-0.012em] decoration-go decoration-3 underline-offset-6 group-hover:underline">Write your own in the sandbox</span>
            <span className="mt-1.5 block text-[18px] text-mute">Change a program, then choose who runs next</span>
          </Link>
        )}
        {before && <Link href={`/learn/${before.slug}/`} prefetch={false} className="flex min-h-11 items-center text-[15px] text-mute underline decoration-line underline-offset-4 hover:text-ink">Back to {before.title}</Link>}
      </div>
    </nav>
  );
}
