import type { Metadata, Viewport } from "next";
import { Funnel_Display, Hanken_Grotesk, Red_Hat_Mono } from "next/font/google";
import { themeScript } from "@/components/ThemeToggle";
import { site } from "@/site";
import "./globals.css";

const display = Funnel_Display({ subsets: ["latin"], variable: "--font-funnel" });
const body = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-hanken" });
const mono = Red_Hat_Mono({ subsets: ["latin"], variable: "--font-redhat" });

export const metadata: Metadata = { title: { default: site.name, template: `%s | ${site.name}` }, description: site.description };
export const viewport: Viewport = { themeColor: "#0E1112", colorScheme: "dark light" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
