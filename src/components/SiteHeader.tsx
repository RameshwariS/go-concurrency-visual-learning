import Link from "next/link";
import { lessons } from "@/content/lessons";
import { site } from "@/site";
import { LessonSteps } from "./LessonSteps";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

/** On a lesson page the header also shows where you are on the path. */
export function SiteHeader({ slug, page }: { slug?: string; page?: "learn" | "sandbox" }) {
  const at = lessons.findIndex((l) => l.slug === slug);
  const link = "flex h-14 items-center border-y-3 border-transparent font-semibold text-mute hover:text-ink aria-[current]:border-b-ink aria-[current]:text-ink";
  return (
    <header className="border-b border-line">
      <a href="#main" className="btn btn-solid absolute top-1.5 left-4 z-10 -translate-y-20 focus:translate-y-0">Skip to the content</a>
      <div className="gutter flex h-14 items-center gap-3 text-ui max-[359px]:gap-2 sm:gap-6">
        <Link href="/" className="mr-auto flex h-11 items-center gap-2.5 text-[18px] font-bold whitespace-nowrap max-[359px]:gap-2 sm:mr-0"><Logo />{site.name}</Link>
        {slug && <LessonSteps slug={slug} />}
        <nav aria-label="Main" className="flex items-center gap-3 max-[359px]:gap-2 sm:ml-auto sm:gap-6">
          <Link href="/learn/" className={link} aria-current={page === "learn" ? "page" : undefined}>
            {slug ? <><span className="lg:hidden" aria-hidden="true">{at + 1} of {lessons.length}</span>{" "}<span className="max-lg:sr-only">Lessons</span></> : "Lessons"}
          </Link>
          <Link href="/sandbox/" className={link} aria-current={page === "sandbox" ? "page" : undefined}>Sandbox</Link>
        </nav>
        <ThemeToggle />
      </div>
    </header>
  );
}
