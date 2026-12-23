"use client";

import Link from "next/link";
import { nextLesson, useProgress } from "@/content/progress";

/** Where to begin, or where you left off. */
export function Start() {
  const next = nextLesson(useProgress());
  return <Link href={next ? `/learn/${next.slug}/` : "/learn/"} className="btn btn-solid min-h-13 px-6 text-[17px]">{!next ? "Look back at the lessons" : next.slug === "goroutines" ? "Start with goroutines" : `Continue with ${next.title}`}</Link>;
}
