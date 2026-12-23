import type { Metadata } from "next";
import Link from "next/link";
import { Contents } from "@/components/Contents";
import { colored, Simulation } from "@/components/Simulation";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { featured } from "@/landing/featured";
import { Hero } from "@/landing/Hero";
import { Orders } from "@/landing/Orders";
import { Start } from "@/landing/Start";
import { site } from "@/site";

export const metadata: Metadata = { title: { absolute: `${site.name}: Go concurrency you can watch` } };

export default async function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="gutter">
        <div className="grid items-start gap-x-14 gap-y-4 pt-[clamp(24px,3vw,40px)] pb-7 lg:grid-cols-[minmax(0,11fr)_minmax(0,15fr)]">
          <h1 className="h1">See what your goroutines are waiting for</h1>
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 lg:pt-1.5">
            <p className="read">A Go program can do many things at once, and that’s hard to picture. So here you can watch it. Twelve lessons for beginners, one step at a time.</p>
            <Start />
          </div>
        </div>
        <Hero code={await Promise.all(featured().map((f) => colored(f.session)))} />

        <section className="pt-[clamp(44px,5vw,72px)]">
          <h2 className="h2">Guess first, then watch</h2>
          <div className="mt-3 mb-6 grid gap-x-14 gap-y-4 lg:grid-cols-2">
            <p className="read">Every lesson starts with something you know, like a mailbox or a shop with one line. Then you see the same idea in a short Go program. You can stop it, go back, and drag it to any moment. The line that’s running lights up in the code.</p>
            <p className="read">Before the interesting part, the gopher asks what you think will happen. Try it here. This program waits for two channels at once, and both have something ready. It takes less than a minute.</p>
          </div>
          <Simulation id="tie" />
        </section>

        <section className="pt-[clamp(32px,4vw,56px)]">
          <h2 className="h2">From your first goroutine to cancellation</h2>
          <div className="mt-3 mb-7 grid gap-x-14 gap-y-4 lg:grid-cols-2">
            <p className="read">You only need to know basic Go: variables, functions and loops. Everything else is explained when it comes up.</p>
            <p className="read">The small recordings show the first program of each lesson. A solid bar is a goroutine that can run, stripes mean that it’s waiting, and red is where it got stuck.</p>
          </div>
          <Contents level={3} />
          <p className="mt-3"><Link href="/learn/" className="link inline-flex min-h-11 items-center">See your progress on the path</Link></p>
        </section>

        <section className="grid items-center gap-x-14 gap-y-8 py-[clamp(44px,5vw,72px)] lg:grid-cols-[minmax(0,11fr)_minmax(0,15fr)]">
          <div>
            <h2 className="h2">Six orders, and all of them are right</h2>
            <p className="read mt-3">Start three goroutines and they can print in any of these orders. In the sandbox you write the program, choose who runs next, and get a list of every way it can end.</p>
            <Link href="/sandbox/" className="btn btn-line mt-5">Open the sandbox</Link>
          </div>
          <Orders />
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
