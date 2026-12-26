import type { Metadata, Viewport } from "next";
import { Figtree, Fredoka, IBM_Plex_Mono } from "next/font/google";
import { themeScript } from "@/components/ThemeToggle";
import { site } from "@/site";
import "./globals.css";

/** Three voices: headings, everything you read, and code. */
const head = Fredoka({ subsets: ["latin"], variable: "--font-fredoka" });
const sans = Figtree({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-figtree" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono" });

export const metadata: Metadata = { title: { default: site.name, template: `%s | ${site.name}` }, description: site.description };
export const viewport: Viewport = { themeColor: "#0a0e19", colorScheme: "dark light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${head.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      {/* The script goes first in the body. In a <head> of our own, React sometimes rebuilt the whole page and lost the theme. */}
      <body className="flex min-h-dvh flex-col"><script dangerouslySetInnerHTML={{ __html: themeScript }} />{children}</body>
    </html>
  );
}
