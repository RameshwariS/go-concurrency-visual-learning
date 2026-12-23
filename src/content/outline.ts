import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scenarios, type ScenarioId } from "@/scenarios";
import { anchor, CODE } from "./anchor";
import type { LessonSlug } from "./lessons";

export interface Stop { id: string; title: string; /** Set for a simulation, which can be watched to the end. */ sim?: ScenarioId }

/** What a lesson is made of, read from its text. The same names become the headings and the anchors on the page. */
function outlineOf(mdx: string): Stop[] {
  return [...mdx.matchAll(/^<(?:Section title="([^"]+)"|(Primer)|Simulation id="([^"]+)")/gm)].map(([, title, primer, sim]) =>
    title ? { id: anchor(title), title } : primer ? { id: anchor(CODE), title: CODE } : { id: `watch-${sim}`, title: scenarios[sim as ScenarioId].title, sim: sim as ScenarioId });
}

/** Runs at build time only. */
export const outline = (slug: LessonSlug) => outlineOf(readFileSync(join(process.cwd(), "src/content/lessons", `${slug}.mdx`), "utf8"));
