"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { lessons } from "@/content/lessons";
import type { Session } from "@/player/session";
import { Gopher } from "@/components/Gopher";
import { Tick } from "@/components/Tick";
import { Rich } from "@/player/Rich";
import { challenges, judge, type Challenge as Task } from "./challenges";
import type { Survey } from "./open";
import { solve, useSolved } from "./solved";

/** The goal of the open challenge, and how close the program is to it. */
export function Challenge({ challenge: c, session, text, survey, shown, off, onWatch, onSwap, onTake }: {
  challenge: Task; session: Session; text: string; survey: Survey | null; /** This is the answer they asked for. */ shown: boolean; /** The text can't run, or it hasn't been read yet. */ off: boolean;
  onWatch: (picks: number[]) => void; onSwap: (code: string) => void; onTake: (id: string) => void;
}) {
  const [help, setHelp] = useState(false);
  const verdict = survey && !off ? judge(c, session, survey) : null;
  const at = challenges.indexOf(c);
  const next = challenges[at + 1];
  const lesson = lessons.find((l) => l.slug === c.lesson)!;
  // Looking at the answer is fine, but it isn't solving it. Coming up with the same program is.
  const earned = !!verdict?.done && !(shown && session.program.source.trim() === c.answer.trim());
  useEffect(() => { if (earned) solve(c.id); }, [earned, c.id]);
  return (
    <section aria-label="Challenge" className="sandbox-goal">
      <div className="flex items-center gap-4">
        {/* Stripes while every order is being tried, and a hop when it works. */}
        <Gopher mood={earned ? "happy" : verdict?.done ? "calm" : verdict ? "asking" : off ? "unsure" : "waiting"} carrot={earned} className="h-16" />
        <div>
          <h2 className="h3">{c.name}</h2>
          <p className="mt-0.5 text-mute">Challenge {at + 1} of {challenges.length}, for the lesson <Link href={`/learn/${c.lesson}/`} prefetch={false} className="link">{lesson.title}</Link></p>
        </div>
      </div>
      <div className="task min-w-0">
        <p className="read-note"><Rich>{c.goal}</Rich></p>
        <div className="mt-1 flex min-h-11 flex-wrap items-center gap-x-5 gap-y-1">
          <p role="status" className="flex items-center gap-2.5">
            <Tick done={earned} />
            <span className={verdict?.done ? "font-bold" : "text-mute"}><Rich>{verdict?.done && !earned ? "This is one answer. It works in every order that Go allows." : verdict?.says ?? (off ? "Waiting for a version that runs." : "Trying every order.")}</Rich></span>
          </p>
          {verdict?.picks && <button type="button" onClick={() => onWatch(verdict.picks!)} className="link min-h-11">Watch that happen</button>}
        </div>
        {help && (
          <div className="mt-1 border-t border-line pt-3">
            <p className="read-note"><Rich>{c.hint}</Rich></p>
            {text !== c.answer && <button type="button" onClick={() => onSwap(c.answer)} className="link min-h-11">Show me one answer</button>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {verdict?.done && next && <button type="button" onClick={() => onTake(next.id)} className="btn btn-solid">Next challenge</button>}
        {!verdict?.done && <button type="button" aria-expanded={help} onClick={() => setHelp(!help)} className="btn btn-line">{help ? "Hide the hint" : "Give me a hint"}</button>}
        {text !== c.code && <button type="button" onClick={() => onSwap(c.code)} className="btn btn-line">Start over</button>}
      </div>
    </section>
  );
}

/** All the challenges, and which ones are solved. */
export function Challenges({ open, onTake }: { open: string | null; onTake: (id: string) => void }) {
  const all = useSolved();
  const solved = challenges.filter((c) => all.includes(c.id)).map((c) => c.id);
  return (
    <section id="challenges" className="scroll-mt-2 pt-4 pb-8">
      <div>
        <h2 className="h2">Challenges</h2>
        <p className="read-note mt-1.5 text-mute">Each one is a program with a problem, and there’s one for every lesson. Your solution is checked in every order that Go allows, so it can’t pass by luck.</p>
        <p className="mt-1 font-bold" aria-live="polite">{solved.length === challenges.length ? "You solved all of them." : solved.length ? `${solved.length} of ${challenges.length} solved` : ""}</p>
      </div>
      <ol className="mt-4 grid gap-x-10 border-b border-line sm:grid-cols-2 lg:grid-cols-3">
        {challenges.map((c, i) => {
          const done = solved.includes(c.id);
          return (
            <li key={c.id} className="border-t border-line">
              <button type="button" onClick={() => onTake(c.id)} aria-current={open === c.id || undefined} className="group flex min-h-14 w-full items-center gap-3 py-2 text-left aria-[current]:bg-stage aria-[current]:shadow-[-10px_0_0_var(--color-stage),10px_0_0_var(--color-stage)]">
                <Tick done={done} />
                <span className="min-w-0">
                  <span className="block font-bold underline-offset-4 group-hover:underline">{i + 1}. {c.name}<span className="sr-only">{done ? ", solved" : ""}</span></span>
                  <span className="block text-meta text-mute">{open === c.id ? "Open now" : lessons.find((l) => l.slug === c.lesson)!.title}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
