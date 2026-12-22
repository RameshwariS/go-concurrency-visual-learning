"use client";

import Link from "next/link";
import { lessons } from "@/content/lessons";
import { isDone, mark, useProgress } from "@/content/progress";
import { Rich } from "@/player/Rich";
import { useSolved } from "@/sandbox/solved";

/** The end of a lesson: something to try, how far you got, and where to go next. */
export function LessonEnd({ slug, challenge }: { slug: string; challenge: { id: string; name: string; goal: string } }) {
  const solved = useSolved().includes(challenge.id);
  const progress = useProgress();
  const entry = progress[slug];
  const done = isDone(entry);
  const at = lessons.findIndex((l) => l.slug === slug);
  const [before, next] = [lessons[at - 1], lessons[at + 1]];
  return (
    <>
      <section className="mt-4 grid gap-x-10 gap-y-3 border-t border-line pt-8 pb-9 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
        <div>
          <h2 className="max-w-[17ch] font-display text-[clamp(26px,2.7vw,36px)] leading-[1.08] font-semibold tracking-[-0.01em]">Now you try</h2>
          <p className="mt-2 text-[15px] text-mute">{solved ? "You’ve solved this one." : "A program to fix in the sandbox."}</p>
        </div>
        <div>
          <h3 className="font-display text-[22px] leading-tight font-semibold">{challenge.name}</h3>
          <p className="mt-1.5 max-w-[60ch] text-[18px] leading-normal text-pretty"><Rich>{challenge.goal}</Rich></p>
          <Link href={`/sandbox/#try=${challenge.id}`} className="mt-4 inline-flex min-h-12 items-center rounded-[9px] border border-line px-5 font-semibold hover:border-chan">{solved ? "Open it again" : "Open this program"}</Link>
        </div>
      </section>
      <nav aria-label="Lessons" className="mb-14 grid gap-x-10 gap-y-7 border-t border-line pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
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
    </>
  );
}
