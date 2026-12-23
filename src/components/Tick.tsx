/** A ticked box, or an empty one. */
export function Tick({ done }: { done: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={`size-5 flex-none ${done ? "text-ink" : "text-rule"}`} aria-hidden="true">
      <rect x="2" y="2" width="16" height="16" rx="3" fill={done ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" />
      {done && <path d="M5.8 10.4l2.8 2.8L14.2 7.2" fill="none" stroke="var(--color-bg)" strokeWidth="2.4" strokeLinejoin="round" />}
    </svg>
  );
}
