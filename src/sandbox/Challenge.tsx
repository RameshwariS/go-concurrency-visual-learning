"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { lessons } from "@/content/lessons";
import type { Session } from "@/player/session";
import { Rich } from "@/player/Rich";
import { challenges, judge, type Challenge as Task } from "./challenges";
import type { Survey } from "./open";
import { solve, useSolved } from "./solved";

const button = "min-h-11 rounded-[9px] border border-line bg-bg px-4 text-[15px] font-semibold hover:border-chan";
const link = "min-h-11 text-[15px] font-semibold underline underline-offset-4 hover:text-chan";

/** A tick in a filled circle, or an empty circle. */
function Mark({ done }: { done: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={`size-5 flex-none ${done ? "text-go" : "text-mute"}`} aria-hidden="true">
      <circle cx="10" cy="10" r="8.5" fill={done ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" />
      {done && <path d="M6 10.4l2.8 2.8L14.2 7.4" fill="none" stroke="var(--color-go-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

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
    <section aria-label="Challenge" className="grid items-start gap-x-8 gap-y-2.5 border-b border-line px-5 py-4 [grid-area:goal] @min-[901px]:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] @min-[901px]:grid-rows-[auto_1fr] @max-[900px]:px-4">
      <div>
        <h2 className="font-display text-[21px] leading-tight font-semibold">{c.name}</h2>
        <p className="mt-1 text-[15px] text-mute">Challenge {at + 1} of {challenges.length}, for the lesson <Link href={`/learn/${c.lesson}/`} prefetch={false} className="underline decoration-line underline-offset-4 hover:text-ink">{lesson.title}</Link></p>
      </div>
      <div className="min-w-0 @min-[901px]:row-span-2">
        <p className="max-w-[66ch] text-[17px] leading-normal text-pretty"><Rich>{c.goal}</Rich></p>
        <div className="mt-2 flex min-h-11 flex-wrap items-center gap-x-5 gap-y-1">
          <p role="status" className="flex items-center gap-2.5 text-[16px]">
            <Mark done={earned} />
            <span className={verdict?.done ? "font-semibold" : "text-mute"}><Rich>{verdict?.done && !earned ? "This is one answer. It works in every order that Go allows." : verdict?.says ?? (off ? "Waiting for a version that runs." : "Trying every order.")}</Rich></span>
          </p>
          {verdict?.picks && <button type="button" onClick={() => onWatch(verdict.picks!)} className={link}>Watch that happen</button>}
        </div>
        {help && (
          <div className="mt-1 max-w-[66ch] border-l-3 border-chan pl-3">
            <p className="text-[16px] leading-normal text-pretty"><Rich>{c.hint}</Rich></p>
            {text !== c.answer && <button type="button" onClick={() => onSwap(c.answer)} className={link}>Show me one answer</button>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {verdict?.done && next && <button type="button" onClick={() => onTake(next.id)} className="min-h-11 rounded-[9px] bg-go px-4 text-[15px] font-semibold text-go-ink hover:brightness-110">Next challenge</button>}
        {!verdict?.done && <button type="button" aria-expanded={help} onClick={() => setHelp(!help)} className={button}>{help ? "Hide the hint" : "Give me a hint"}</button>}
        {text !== c.code && <button type="button" onClick={() => onSwap(c.code)} className={button}>Start over</button>}
      </div>
    </section>
  );
}

/** All the challenges, and which ones are solved. */
export function Challenges({ open, onTake }: { open: string | null; onTake: (id: string) => void }) {
  const all = useSolved();
  const solved = challenges.filter((c) => all.includes(c.id)).map((c) => c.id);
  return (
    <section id="challenges" className="grid gap-x-10 gap-y-5 border-t border-line py-[clamp(30px,3.4vw,50px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <div>
        <h2 className="max-w-[17ch] font-display text-[clamp(26px,2.7vw,36px)] leading-[1.08] font-semibold tracking-[-0.01em] text-balance">Challenges</h2>
        <p className="mt-3 max-w-[38ch] text-mute text-pretty">Each one is a program with a problem, and there’s one for every lesson. Your solution is checked in every order that Go allows, so it can’t pass by luck.</p>
        <p className="mt-3 font-semibold" aria-live="polite">{solved.length === challenges.length ? "You solved all of them." : solved.length ? `${solved.length} of ${challenges.length} solved` : ""}</p>
      </div>
      <ol className="grid gap-x-8 self-start sm:grid-cols-2">
        {challenges.map((c, i) => {
          const done = solved.includes(c.id);
          return (
            <li key={c.id} className="border-t border-line">
              <button type="button" onClick={() => onTake(c.id)} aria-current={open === c.id || undefined} className="group flex min-h-14 w-full items-center gap-3 py-2 text-left">
                <Mark done={done} />
                <span className="min-w-0">
                  <span className="block font-semibold decoration-chan decoration-2 underline-offset-4 group-hover:underline">{i + 1}. {c.name}<span className="sr-only">{done ? ", solved" : ""}</span></span>
                  <span className="block text-[15px] text-mute">{open === c.id ? "Open now" : lessons.find((l) => l.slug === c.lesson)!.title}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
