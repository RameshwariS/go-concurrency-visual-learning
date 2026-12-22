import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="gutter py-[clamp(56px,10vw,140px)]">
        <h1 className="font-display text-[clamp(38px,5vw,64px)] leading-[1.02] font-semibold tracking-[-0.018em]">This page doesn’t exist</h1>
        <p className="mt-4 max-w-[52ch] text-[18px] text-mute">The address may be mistyped, or the page may have moved.</p>
        <Link href="/learn/" className="mt-7 flex min-h-12 w-fit items-center rounded-[9px] bg-go px-5 font-semibold text-go-ink hover:brightness-110">See all the lessons</Link>
      </main>
      <SiteFooter />
    </>
  );
}
