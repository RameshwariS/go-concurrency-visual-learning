import Link from "next/link";
import { lessons } from "@/content/lessons";
import { site } from "@/site";
import { LessonSteps } from "./LessonSteps";
import { ThemeToggle } from "./ThemeToggle";

/** On a lesson page the header also shows where you are on the path. */
export function SiteHeader({ slug, page }: { slug?: string; page?: "learn" | "sandbox" }) {
  const at = lessons.findIndex((l) => l.slug === slug);
  const link = "flex h-11 items-center font-medium text-mute hover:text-ink aria-[current]:text-ink";
  return (
    <header className="border-b border-line">
      <a href="#main" className="absolute left-4 z-10 -translate-y-20 rounded-b-lg bg-go px-4 py-2 font-semibold text-go-ink focus:translate-y-0">Skip to the content</a>
      <div className="gutter flex h-14 items-center gap-3 text-[15px] sm:gap-6">
        <Link href="/" className="mr-auto flex h-11 items-center font-display text-[19px] font-semibold sm:mr-0">{site.name}</Link>
        {slug && <LessonSteps slug={slug} />}
        <nav aria-label="Main" className="flex items-center gap-3 sm:ml-auto sm:gap-6">
          <Link href="/learn/" className={link} aria-current={page === "learn" ? "page" : undefined}>
            {slug ? <><span className="sm:hidden">{at + 1} of {lessons.length}</span><span className="max-sm:sr-only">Lessons</span></> : "Lessons"}
          </Link>
          <Link href="/sandbox/" className={link} aria-current={page === "sandbox" ? "page" : undefined}>Sandbox</Link>
        </nav>
        <ThemeToggle />
      </div>
    </header>
  );
}
