import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="gutter py-[clamp(40px,6vw,88px)]">
        <h1 className="h1">This page doesn’t exist</h1>
        <p className="read mt-3">The address may be mistyped, or the page may have moved.</p>
        <Link href="/learn/" className="btn btn-solid mt-6">See all the lessons</Link>
      </main>
      <SiteFooter />
    </>
  );
}
