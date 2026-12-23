"use client";

import { useEffect, useState } from "react";
import { useProgress } from "@/content/progress";
import type { Stop } from "@/content/outline";

/** The parts of this lesson and how far you have read. Simulations get a mark, which fills in once you have watched them. */
export function LessonOutline({ slug, stops }: { slug: string; stops: Stop[] }) {
  const seen = useProgress()[slug]?.seen ?? [];
  const [here, setHere] = useState(stops[0].id);

  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      // The current part is the last one whose beginning has passed the upper third of the window.
      const line = innerHeight / 3;
      const passed = stops.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < line);
      setHere((passed.at(-1) ?? stops[0]).id);
    };
    const later = () => { frame ||= requestAnimationFrame(look); };
    look();
    addEventListener("scroll", later, { passive: true });
    addEventListener("resize", later);
    return () => { cancelAnimationFrame(frame); removeEventListener("scroll", later); removeEventListener("resize", later); };
  }, [stops]);

  return (
    <ol className="border-l-2 border-line">
      {stops.map(({ id, title, sim }) => {
        const done = !!sim && seen.includes(sim);
        return (
          <li key={id}>
            <a href={`#${id}`} aria-current={id === here ? "location" : undefined} className={`-ml-0.5 flex gap-2 border-l-2 border-transparent py-[5px] pl-3.5 text-meta leading-[1.35] text-pretty hover:text-ink aria-[current]:border-ink aria-[current]:font-semibold aria-[current]:text-ink ${sim ? "text-ink" : "text-mute"}`}>
              {sim && <svg viewBox="0 0 12 12" className="mt-[3px] size-3 flex-none" aria-hidden="true"><path d="M2 1.5v9L10.5 6z" fill={done ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>}
              <span>{title}{sim && <span className="sr-only">{done ? ", simulation, watched" : ", simulation"}</span>}</span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}
