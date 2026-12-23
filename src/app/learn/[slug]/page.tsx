import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Code } from "@/components/Code";
import { highlight } from "@/components/highlight";
import { LessonEnd } from "@/components/LessonEnd";
import { LessonOutline } from "@/components/LessonOutline";
import { LessonScope } from "@/components/LessonScope";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TRY } from "@/content/anchor";
import { lessons, pages, type LessonSlug } from "@/content/lessons";
import { outline } from "@/content/outline";
import { challengeFor } from "@/sandbox/challenges";
import { go } from "@/sim";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => lessons.map(({ slug }) => ({ slug }));

const find = (slug: string) => lessons.find((l) => l.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lesson = find((await params).slug);
  return lesson ? { title: lesson.title, description: lesson.lead } : {};
}

export default async function LessonPage({ params }: Props) {
  const { slug } = await params;
  const lesson = find(slug);
  if (!lesson) notFound();
  const { id, name, goal, code } = challengeFor(slug)!;
  const { default: Lesson } = await pages[slug as LessonSlug]();
  const stops = [...outline(slug as LessonSlug), TRY];
  return (
    <>
      <SiteHeader slug={slug} />
      <main id="main" className="gutter lesson">
        <nav aria-label="In this lesson" className="lesson-rail">
          <p className="mb-2.5 font-bold">In this lesson</p>
          <LessonOutline slug={slug} stops={stops} />
        </nav>
        <div className="lesson-main">
          <h1 className="h1">{lesson.title}</h1>
          <p className="read mt-3">{lesson.lead}</p>
          <p className="mt-1"><a href="#watch" className="link inline-flex min-h-11 items-center">Go to the first simulation</a></p>
          <details className="lesson-menu group mt-2 rounded-ui border border-line">
            <summary className="flex min-h-12 cursor-pointer items-center gap-2.5 px-4 font-bold hover:bg-stage">
              <svg viewBox="0 0 12 12" className="size-2.5 flex-none fill-current group-open:rotate-90" aria-hidden="true"><path d="M3 1l7 5l-7 5z" /></svg>
              In this lesson
            </summary>
            <nav aria-label="In this lesson" className="px-4 pt-1 pb-4"><LessonOutline slug={slug} stops={stops} /></nav>
          </details>
          <LessonScope slug={slug}><div className="lesson-body mt-3 border-t border-line"><Lesson /></div></LessonScope>
          <LessonEnd slug={slug} challenge={{ id, name, goal }}><Code lines={await highlight(code, go(code).channelNames)} numbers /></LessonEnd>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
