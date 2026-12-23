import type { Metadata } from "next";
import { Contents } from "@/components/Contents";
import { PathProgress } from "@/components/PathProgress";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Lessons", description: "Twelve lessons on Go concurrency, from your first goroutine to pipelines and cancellation." };

export default function LearnPage() {
  return (
    <>
      <SiteHeader page="learn" />
      <main id="main" className="gutter pt-[clamp(24px,3vw,40px)] pb-16">
        <h1 className="h1">Twelve lessons</h1>
        <p className="read mt-3 mb-5">Each one is a few small programs that you can watch, stop and change. You only need to know basic Go: variables, functions and loops.</p>
        <PathProgress />
        <p className="read-note mt-8 mb-6 text-mute">The small recordings show the first program of each lesson. A solid bar is a goroutine that can run, stripes mean that it’s waiting, and red is where it got stuck.</p>
        <Contents level={2} />
      </main>
      <SiteFooter />
    </>
  );
}
