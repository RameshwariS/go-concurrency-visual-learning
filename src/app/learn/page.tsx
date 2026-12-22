import type { Metadata } from "next";
import { LearningMap } from "@/components/LearningMap";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Lessons", description: "Twelve lessons on Go concurrency, from your first goroutine to pipelines and cancellation." };

export default function LearnPage() {
  return (
    <>
      <SiteHeader page="learn" />
      <main id="main" className="gutter pb-20">
        <h1 className="pt-[clamp(32px,4vw,56px)] font-display text-[clamp(38px,5vw,64px)] leading-[1.02] font-semibold tracking-[-0.018em]">Twelve lessons</h1>
        <p className="mt-3 mb-7 max-w-[56ch] text-[18px] text-mute text-pretty">Each one is a few small programs that you can watch, stop and change. You only need to know basic Go: variables, functions and loops.</p>
        <LearningMap />
      </main>
      <SiteFooter />
    </>
  );
}
