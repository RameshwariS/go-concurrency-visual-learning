"use client";

import { createContext, useContext, useMemo } from "react";
import { watched } from "@/content/progress";

const Lesson = createContext<{ join: (id: string) => void; finish: (id: string) => void } | null>(null);

/** Players inside a lesson report here when they were watched to the end. Elsewhere this is null. */
export const useLesson = () => useContext(Lesson);

export function LessonScope({ slug, children }: { slug: string; children: React.ReactNode }) {
  const value = useMemo(() => {
    const all = new Set<string>();
    return { join: (id: string) => { all.add(id); }, finish: (id: string) => watched(slug, id, all.size) };
  }, [slug]);
  return <Lesson value={value}>{children}</Lesson>;
}
