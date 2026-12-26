import type { Metadata } from "next";
import Link from "next/link";
import { Simulation } from "@/components/Simulation";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Handoff } from "@/landing/Handoff";
import { Key } from "@/landing/Key";
import { LessonNames } from "@/landing/LessonNames";
import { Orders } from "@/landing/Orders";
import { Start } from "@/landing/Start";
import { site } from "@/site";

export const metadata: Metadata = { title: { absolute: `${site.name}: Go concurrency you can watch` } };

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="gutter grid justify-items-center gap-5 pt-[clamp(32px,min(4.5vw,6.5vh),64px)] pb-2 text-center">
          <h1 className="max-w-[17em] font-head text-title font-semibold tracking-[-0.022em] text-balance">See what your goroutines are waiting for</h1>
          <p className="read max-w-[62ch] text-balance">Go programs do many things at once, and that’s hard to picture. Here you can watch it happen, in twelve short lessons for beginners.</p>
          <Start />
        </div>
        <Handoff />

        <section className="gutter pt-[clamp(56px,7vw,96px)]">
          <div className="mb-8 grid items-end gap-x-14 gap-y-7 lg:grid-cols-[minmax(0,13fr)_minmax(0,11fr)]">
            <div>
              <h2 className="h2">The same carrot, in Go</h2>
              <p className="read mt-3">This is the program behind the two gophers. In the lessons, a goroutine is a block that moves along its own lane, and the block shows how it’s doing. Press Play. Halfway through, the gopher asks what you think will happen.</p>
            </div>
            <Key />
          </div>
          <Simulation id="carrot" />
        </section>

        <section className="gutter py-[clamp(56px,7vw,96px)]">
          <h2 className="h2">Twelve lessons, from your first goroutine to cancellation</h2>
          <p className="read mt-3 mb-7">You only need to know basic Go: variables, functions and loops.</p>
          <LessonNames />
          <p className="border-t border-line pt-3"><Link href="/learn/" className="link inline-flex min-h-11 items-center">See the whole path</Link></p>
        </section>

        <div className="border-t-3 border-rule bg-stage">
          <section className="gutter grid items-center gap-x-14 gap-y-8 py-[clamp(44px,5vw,72px)] lg:grid-cols-[minmax(0,11fr)_minmax(0,15fr)]">
            <div>
              <h2 className="h2">Six orders, and all of them are right</h2>
              <p className="read mt-3">Three goroutines can print in any of these orders. In the sandbox you write the program, and choose who runs next.</p>
              <Link href="/sandbox/" className="btn btn-line mt-5">Open the sandbox</Link>
            </div>
            <Orders />
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
