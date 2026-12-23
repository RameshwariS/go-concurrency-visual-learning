import type { Metadata } from "next";
import Link from "next/link";
import { Simulation } from "@/components/Simulation";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Handoff } from "@/landing/Handoff";
import { LessonNames } from "@/landing/LessonNames";
import { Orders } from "@/landing/Orders";
import { Start } from "@/landing/Start";
import { site } from "@/site";

export const metadata: Metadata = { title: { absolute: `${site.name}: Go concurrency you can watch` } };

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="gutter">
        <div className="grid items-start gap-x-14 gap-y-4 pt-[clamp(28px,4vw,52px)] lg:grid-cols-[minmax(0,11fr)_minmax(0,13fr)]">
          <h1 className="h1">See what your goroutines are waiting for</h1>
          <div className="lg:pt-1.5">
            <p className="read">Go programs do many things at once, and that’s hard to picture. Here you can watch it happen, in twelve short lessons for beginners.</p>
            <p className="mt-4"><Start /></p>
          </div>
        </div>
        <Handoff />

        <section className="pt-[clamp(64px,8vw,112px)]">
          <h2 className="h2">The same carrot, in Go</h2>
          <p className="read mt-3 mb-6">This is the program behind the two gophers. Press Play, and the line that’s running lights up. Halfway through, the gopher asks what you think will happen.</p>
          <Simulation id="carrot" />
        </section>

        <section className="pt-[clamp(56px,7vw,96px)]">
          <h2 className="h2">Twelve lessons, from your first goroutine to cancellation</h2>
          <p className="read mt-3 mb-7">You only need to know basic Go: variables, functions and loops.</p>
          <LessonNames />
          <p className="mt-4"><Link href="/learn/" className="link inline-flex min-h-11 items-center">See the whole path</Link></p>
        </section>

        <section className="grid items-center gap-x-14 gap-y-8 py-[clamp(64px,8vw,112px)] lg:grid-cols-[minmax(0,11fr)_minmax(0,15fr)]">
          <div>
            <h2 className="h2">Six orders, and all of them are right</h2>
            <p className="read mt-3">Three goroutines can print in any of these orders. In the sandbox you write the program, and choose who runs next.</p>
            <Link href="/sandbox/" className="btn btn-line mt-5">Open the sandbox</Link>
          </div>
          <Orders />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
