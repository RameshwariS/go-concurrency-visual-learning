/** The post office from outside, with a window for every lesson. `done` says which ones have their light on. */
export const Facade = ({ done, className = "h-16" }: { done: boolean[]; className?: string }) => (
  <svg viewBox="0 0 124 96" className={`facade flex-none ${className}`} aria-hidden="true">
    <path className="top" d="M16 4h92l12 16H4z" />
    <path className="front" d="M4 20h116v6h-6v70H10V26H4z" />
    {done.map((lit, i) => <rect key={i} className="window" data-lit={lit || undefined} x={18 + (i % 4) * 23} y={32 + Math.floor(i / 4) * 20} width="19" height="14" rx="2.5" />)}
  </svg>
);
