import type { Metadata, Viewport } from "next";
import { Overpass, Overpass_Mono, Source_Serif_4 } from "next/font/google";
import { themeScript } from "@/components/ThemeToggle";
import { site } from "@/site";
import "./globals.css";

/** Three voices: the interface, explanations, and code. */
const sans = Overpass({ subsets: ["latin"], variable: "--font-overpass" });
const read = Source_Serif_4({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-source-serif" });
const mono = Overpass_Mono({ subsets: ["latin"], variable: "--font-overpass-mono" });

export const metadata: Metadata = { title: { default: site.name, template: `%s | ${site.name}` }, description: site.description };
export const viewport: Viewport = { themeColor: "#17191a", colorScheme: "dark light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${read.variable} ${mono.variable}`} suppressHydrationWarning>
      {/* The script goes first in the body. In a <head> of our own, React sometimes rebuilt the whole page and lost the theme. */}
      <body className="flex min-h-dvh flex-col"><script dangerouslySetInnerHTML={{ __html: themeScript }} />{children}</body>
    </html>
  );
}
