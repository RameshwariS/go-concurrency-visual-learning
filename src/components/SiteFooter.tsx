import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-line">
      <div className="gutter flex flex-wrap items-start justify-between gap-x-12 gap-y-3 py-7 text-meta text-mute">
        <div className="grid max-w-[88ch] gap-2 text-pretty">
          <p>These animations are simulated. They follow Go’s rules, but they don’t compile or run Go code, and they don’t show real timing. Where Go doesn’t promise an order, you can switch between the runs it allows.</p>
          <p>The gopher is based on the <a href="https://go.dev/blog/gopher" className="link">Go gopher</a> by Renée French, used under <a href="https://creativecommons.org/licenses/by/4.0/" className="link">CC BY 4.0</a>.</p>
        </div>
        <nav aria-label="Footer" className="-my-2.5 flex gap-6 text-ui font-semibold">
          <Link href="/learn/" className="flex min-h-11 items-center hover:text-ink">Lessons</Link>
          <Link href="/sandbox/" className="flex min-h-11 items-center hover:text-ink">Sandbox</Link>
        </nav>
      </div>
    </footer>
  );
}
