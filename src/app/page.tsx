import type { Metadata } from "next";
import Link from "next/link";
import { Section } from "@/components/Section";
import { Simulation } from "@/components/Simulation";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Hero } from "@/landing/Hero";
import { LessonList } from "@/landing/LessonList";
import { Orders } from "@/landing/Orders";
import { site } from "@/site";

export const metadata: Metadata = { title: { absolute: `${site.name}: Go concurrency you can watch` } };

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero />
        <div className="gutter pt-[clamp(20px,3vw,44px)]">
          <Section title="Guess first, then watch">
            <p>Every lesson starts with something you know, like a mailbox or a shop with one line. Then you see the same idea in a short Go program. You can stop it, go back, and drag it to any moment. The line that’s running lights up in the code.</p>
            <p>Before the interesting part, you’re asked what you think will happen. Try it here. This program waits for two channels at once, and both have something ready. It takes less than a minute.</p>
          </Section>
          <Simulation id="tie" />
        </div>

        <div className="gutter pt-[clamp(56px,7vw,110px)]">
          <h2 className="mb-7 font-display text-[clamp(30px,3.6vw,50px)] leading-[1.04] font-semibold tracking-[-0.015em]">From your first goroutine to cancellation</h2>
          <p className="mb-8 max-w-[60ch] text-[18px] leading-normal text-mute text-pretty">You only need to know basic Go: variables, functions and loops. Everything else is explained when it comes up.</p>
          <LessonList />
          <p className="border-t border-line pt-4"><Link href="/learn/" className="flex min-h-11 w-fit items-center font-semibold underline underline-offset-4 hover:text-chan">See it as a path</Link></p>
        </div>

        <div className="gutter grid items-center gap-x-10 gap-y-9 py-[clamp(56px,7vw,110px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
          <div>
            <h2 className="max-w-[14ch] font-display text-[clamp(30px,3.6vw,50px)] leading-[1.04] font-semibold tracking-[-0.015em] text-balance">Six orders, and all of them are right</h2>
            <p className="mt-4 max-w-[42ch] text-[18px] text-mute text-pretty">Start three goroutines and they can print in any of these orders. In the sandbox you write the program, choose who runs next, and get a list of every way it can end.</p>
            <Link href="/sandbox/" className="mt-6 flex min-h-12 w-fit items-center rounded-[9px] border border-line px-5 font-semibold hover:border-chan">Open the sandbox</Link>
          </div>
          <Orders />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
