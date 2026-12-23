"use client";

import Link from "next/link";
import { nextLesson, useProgress } from "@/content/progress";

/** Where to begin, or where you left off. It leaves room for the gopher on the right. */
export function Start() {
  const next = nextLesson(useProgress());
  return (
    <div className="flex flex-wrap gap-2.5 lg:max-w-[calc(100%-120px)] min-[1440px]:max-w-[calc(100%-350px)]">
      <Link href={next ? `/learn/${next.slug}/` : "/learn/"} className="btn btn-solid">{!next ? "Look back at the lessons" : next.slug === "goroutines" ? "Start with goroutines" : `Continue with ${next.title}`}</Link>
      <Link href="/sandbox/" className="btn btn-line">Open the sandbox</Link>
    </div>
  );
}
