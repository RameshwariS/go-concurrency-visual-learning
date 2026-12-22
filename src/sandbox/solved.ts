"use client";

import { useSyncExternalStore } from "react";

/** Which challenges the learner has solved. Kept in this browser only. */
const KEY = "solved";
const NONE: readonly string[] = [];
const listeners = new Set<() => void>();
let raw: string | null = null;
let saved = NONE;

/** Returns the same list until the stored text changes, which is what React needs. */
function read(): readonly string[] {
  let now: string | null = null;
  try { now = localStorage.getItem(KEY); } catch { return saved; }
  if (now === raw) return saved;
  raw = now;
  try { const all: unknown = JSON.parse(now ?? "[]"); saved = Array.isArray(all) ? all.filter((id) => typeof id === "string") : NONE; } catch { saved = NONE; }
  return saved;
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  window.addEventListener("storage", f);
  return () => { listeners.delete(f); window.removeEventListener("storage", f); };
};

export const useSolved = () => useSyncExternalStore(subscribe, read, () => NONE);

function write(next: readonly string[]) {
  saved = next;
  raw = JSON.stringify(next);
  // Without storage, it still lasts until the page is closed.
  try { localStorage.setItem(KEY, raw); } catch {}
  listeners.forEach((f) => f());
}
export const solve = (id: string) => { if (!read().includes(id)) write([...read(), id]); };
