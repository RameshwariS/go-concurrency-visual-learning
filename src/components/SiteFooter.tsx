import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line">
      <div className="gutter flex flex-wrap items-start justify-between gap-x-10 gap-y-4 py-8 text-[15px] text-mute">
        <p className="max-w-[72ch] text-pretty">
          These animations are simulated. They follow Go’s rules, but they don’t compile or run Go code, and they don’t show real timing. Where Go doesn’t promise an order, you can switch between the runs it allows.
        </p>
        <nav aria-label="Footer" className="flex gap-6 font-medium">
          <Link href="/learn/" className="hover:text-ink">Lessons</Link>
          <Link href="/sandbox/" className="hover:text-ink">Sandbox</Link>
        </nav>
      </div>
    </footer>
  );
}
