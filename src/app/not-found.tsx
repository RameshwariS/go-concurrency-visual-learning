import type { Metadata } from "next";
import Link from "next/link";
import { Gopher } from "@/components/Gopher";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="gutter py-[clamp(40px,6vw,88px)]">
        <div className="mb-9 flex max-w-xl justify-end border-b-4 border-rule pr-12">
          <Gopher mood="unsure" peek className="h-32" />
        </div>
        <h1 className="h1">This page doesn’t exist</h1>
        <p className="read mt-3">The gopher dug everywhere and couldn’t find it. The address may be mistyped, or the page may have moved.</p>
        <Link href="/learn/" className="btn btn-solid mt-6">See all the lessons</Link>
      </main>
      <SiteFooter />
    </>
  );
}
