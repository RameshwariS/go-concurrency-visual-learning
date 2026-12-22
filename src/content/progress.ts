"use client";

import { useSyncExternalStore } from "react";
import { lessons } from "./lessons";

/** What the learner has done in one lesson. Kept in this browser only. */
export interface Entry {
  /** Simulations that were watched to the end. */
  seen: string[];
  /** How many simulations the lesson has. */
  of: number;
  /** Set when the learner marked the lesson as done. */
  marked?: boolean;
}
export type Progress = Record<string, Entry | undefined>;

const KEY = "progress";
const NONE: Progress = {};
const listeners = new Set<() => void>();
let raw: string | null = null;
let saved: Progress = NONE;

/** Returns the same object until the stored text changes, which is what React needs. */
function read(): Progress {
  let now: string | null = null;
  try { now = localStorage.getItem(KEY); } catch { return saved; }
  if (now !== raw) {
    raw = now;
    try { saved = clean(JSON.parse(now ?? "{}")); } catch { saved = NONE; }
  }
  return saved;
}

/** Ignores anything that doesn't look like progress, so old or damaged data can't break a page. */
export function clean(data: unknown): Progress {
  if (!data || typeof data !== "object") return NONE;
  const out: Progress = {};
  for (const { slug } of lessons) {
    const e = (data as Record<string, unknown>)[slug] as Partial<Entry> | undefined;
    if (e && Array.isArray(e.seen) && typeof e.of === "number") out[slug] = { seen: e.seen.filter((s) => typeof s === "string"), of: e.of, ...(e.marked ? { marked: true } : {}) };
  }
  return out;
}

function write(next: Progress) {
  saved = next;
  raw = JSON.stringify(next);
  // Without storage, progress still lasts until the page is closed.
  try { localStorage.setItem(KEY, raw); } catch {}
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  window.addEventListener("storage", f);
  return () => { listeners.delete(f); window.removeEventListener("storage", f); };
};

export const useProgress = () => useSyncExternalStore(subscribe, read, () => NONE);

export const isDone = (e: Entry | undefined) => !!e && (!!e.marked || (e.of > 0 && e.seen.length >= e.of));
/** The first lesson that isn't done yet. */
export const nextLesson = (p: Progress) => lessons.find((l) => !isDone(p[l.slug]));

export function watched(slug: string, id: string, of: number) {
  const p = read();
  const e = p[slug];
  if (e?.seen.includes(id) && e.of === of) return;
  write({ ...p, [slug]: { ...e, seen: [...new Set([...(e?.seen ?? []), id])], of } });
}
export function mark(slug: string, done: boolean) {
  const p = read();
  write({ ...p, [slug]: done ? { seen: p[slug]?.seen ?? [], of: p[slug]?.of ?? 0, marked: true } : undefined });
}
export const clearProgress = () => write({});
