"use client";

import Link from "next/link";
import { TRY } from "@/content/anchor";
import { lessons } from "@/content/lessons";
import { isDone, mark, useProgress } from "@/content/progress";
import { Gopher } from "./Gopher";
import { Rich } from "@/player/Rich";
import { useSolved } from "@/sandbox/solved";

/** The end of a lesson: something to try, how far you got, and where to go next. `children` is the code of the challenge. */
export function LessonEnd({ slug, challenge, children }: { slug: string; challenge: { id: string; name: string; goal: string }; children: React.ReactNode }) {
  const solved = useSolved().includes(challenge.id);
  const entry = useProgress()[slug];
  const done = isDone(entry);
  const at = lessons.findIndex((l) => l.slug === slug);
  const [before, next] = [lessons[at - 1], lessons[at + 1]];
  return (
    <>
      <section id={TRY.id} className="grid gap-x-12 gap-y-5 pt-5 pb-10 @min-[860px]:grid-cols-2">
        <div>
          <h2 className="h2">{TRY.title}</h2>
          <h3 className="h3 mt-4">{challenge.name}</h3>
          <p className="read mt-1.5"><Rich>{challenge.goal}</Rich></p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href={`/sandbox/#try=${challenge.id}`} className="btn btn-solid">{solved ? "Open it again" : "Fix it in the sandbox"}</Link>
            {solved && <p className="font-semibold">You’ve solved this one.</p>}
          </div>
        </div>
        <pre tabIndex={0} aria-label="The program to fix" className="overflow-x-auto rounded-ui border border-line bg-raise px-4 py-3 text-meta leading-[1.7] font-medium [tab-size:3]">{children}</pre>
      </section>
      <nav aria-label="Next lesson" className="mb-12 grid gap-x-12 gap-y-7 border-t border-line pt-6 @min-[860px]:grid-cols-2">
        <div>
          {next ? (
            <Link href={`/learn/${next.slug}/`} className="group block">
              <span className="text-mute">Next, lesson {at + 2}</span>
              <span className="h2 mt-0.5 block decoration-2 underline-offset-5 group-hover:underline">{next.title}</span>
              <span className="mt-1 block text-mute">{next.short}</span>
            </Link>
          ) : (
            <Link href="/sandbox/" className="group block">
              <span className="text-mute">That was the last lesson</span>
              <span className="h2 mt-0.5 block decoration-2 underline-offset-5 group-hover:underline">Write your own in the sandbox</span>
              <span className="mt-1 block text-mute">Change a program, then choose who runs next</span>
            </Link>
          )}
          {before && <Link href={`/learn/${before.slug}/`} prefetch={false} className="link mt-2 inline-flex min-h-11 items-center text-mute">Back to {before.title}</Link>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex items-center gap-4">
            <Gopher mood={done ? "happy" : "calm"} carrot={done} className="h-20" />
            <div>
              <p className="font-bold" aria-live="polite">{done ? "You’ve done this lesson" : entry?.seen.length ? `${entry.seen.length} of ${entry.of} simulations watched` : "Not finished yet"}</p>
              <p className="mt-0.5 max-w-[40ch] text-mute text-pretty">{done ? "The gopher gets a carrot, and the lesson is ticked off on your path." : "Watch every simulation to the end, or tick the lesson off yourself."}</p>
            </div>
          </div>
          <button type="button" onClick={() => mark(slug, !done)} className="btn btn-line">{done ? "Mark as not done" : "Mark as done"}</button>
        </div>
      </nav>
    </>
  );
}
