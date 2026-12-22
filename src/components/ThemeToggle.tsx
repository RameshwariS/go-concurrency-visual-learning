"use client";

import { useSyncExternalStore } from "react";

const KEY = "theme";
const listeners = new Set<() => void>();
const read = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");

/** Runs before the page is drawn, so a saved light theme never flashes dark. */
export const themeScript = `try{if(localStorage.getItem("${KEY}")==="light")document.documentElement.dataset.theme="light"}catch{}`;

export function ThemeToggle() {
  const theme = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, read, () => "dark");
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => {
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem(KEY, next); } catch {}
        listeners.forEach((f) => f());
      }}
      aria-label={`Use the ${next} theme`}
      className="-mr-2.5 grid size-11 place-items-center rounded-full text-mute hover:bg-stage hover:text-ink"
    >
      <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        {theme === "dark"
          ? <><circle cx="10" cy="10" r="3.6" fill="currentColor" stroke="none" /><path d="M10 1.8v1.9M10 16.3v1.9M1.8 10h1.9M16.3 10h1.9M4.2 4.2l1.35 1.35M14.45 14.45l1.35 1.35M15.8 4.2l-1.35 1.35M5.55 14.45L4.2 15.8" /></>
          : <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7z" fill="currentColor" stroke="none" />}
      </svg>
    </button>
  );
}
