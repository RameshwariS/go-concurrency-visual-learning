import { lessons } from "@/content/lessons";
import { outline } from "@/content/outline";
import { LessonTable } from "./LessonTable";
import { MiniTrace } from "./MiniTrace";

/** The whole path, with a recording of the first program in every lesson. */
export const Contents = ({ level }: { level: 2 | 3 }) => (
  <LessonTable level={level} traces={Object.fromEntries(lessons.map(({ slug }) => [slug, <MiniTrace key={slug} id={outline(slug).find((s) => s.sim)!.sim!} />]))} />
);
