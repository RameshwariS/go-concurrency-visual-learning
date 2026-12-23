"use client";

import Link from "next/link";
import { nextLesson, useProgress } from "@/content/progress";

/** Where to begin, or where you left off. */
export function Start() {
  const next = nextLesson(useProgress());
  return (
    <div className="flex flex-wrap gap-2.5">
      <Link href={next ? `/learn/${next.slug}/` : "/learn/"} className="btn btn-solid">{!next ? "Look back at the lessons" : next.slug === "goroutines" ? "Start with goroutines" : `Continue with ${next.title}`}</Link>
      <Link href="/sandbox/" className="btn btn-line">Open the sandbox</Link>
    </div>
  );
}
