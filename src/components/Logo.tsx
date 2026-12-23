/** A tiny recording: one goroutine starts another, and then waits for it. */
export function Logo() {
  return (
    <svg viewBox="0 0 26 22" className="h-[22px] w-[26px] flex-none" aria-hidden="true">
      <path d="M0 3h12v6H0z" fill="var(--color-g1)" />
      <path d="M12 3h4l-4 5zM19 3h4l-6 6h-4zM26 3v2l-4 4h-3z" fill="var(--color-g1)" />
      <path d="M7 9h2.5v4H26v6H7z" fill="var(--color-g2)" />
    </svg>
  );
}
