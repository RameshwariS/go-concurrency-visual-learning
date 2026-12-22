import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonEnd } from "@/components/LessonEnd";
import { LessonScope } from "@/components/LessonScope";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { lessons, pages, type LessonSlug } from "@/content/lessons";
import { challengeFor } from "@/sandbox/challenges";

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
  const { id, name, goal } = challengeFor(slug)!;
  const { default: Lesson } = await pages[slug as LessonSlug]();
  return (
    <>
      <SiteHeader slug={slug} />
      <main id="main" className="gutter">
        <div className="grid items-end gap-x-10 gap-y-3 pt-[clamp(24px,2vw,30px)] pb-[clamp(18px,1.6vw,24px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
          <h1 className="font-display text-[clamp(34px,3.2vw,46px)] leading-[1.02] font-semibold tracking-[-0.015em] text-balance">{lesson.title}</h1>
          <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
            <p className="max-w-[52ch] text-[18px] leading-normal text-mute text-pretty">{lesson.lead}</p>
            <a href="#watch" className="flex min-h-11 items-center font-semibold underline underline-offset-4 hover:text-chan">Go to the first simulation</a>
          </div>
        </div>
        <hr className="border-line" />
        <LessonScope slug={slug}><Lesson /></LessonScope>
        <LessonEnd slug={slug} challenge={{ id, name, goal }} />
      </main>
      <SiteFooter />
    </>
  );
}
