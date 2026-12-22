import { expect, test } from "vitest";
import { lessons, parts } from "./lessons";
import { clean, isDone, nextLesson } from "./progress";

test("a lesson is done when every simulation was watched, or when it was marked", () => {
  expect(isDone(undefined)).toBe(false);
  expect(isDone({ seen: ["a"], of: 2 })).toBe(false);
  expect(isDone({ seen: ["a", "b"], of: 2 })).toBe(true);
  expect(isDone({ seen: [], of: 0 })).toBe(false);
  expect(isDone({ seen: [], of: 3, marked: true })).toBe(true);
});
test("the next lesson is the first one that isn’t done", () => {
  expect(nextLesson({})!.slug).toBe("goroutines");
  expect(nextLesson({ goroutines: { seen: [], of: 0, marked: true }, select: { seen: [], of: 0, marked: true } })!.slug).toBe("waitgroup");
  expect(nextLesson(Object.fromEntries(lessons.map((l) => [l.slug, { seen: [], of: 0, marked: true }])))).toBeUndefined();
});
test("damaged data is ignored", () => {
  expect(clean(null)).toEqual({});
  expect(clean([1, 2])).toEqual({});
  expect(clean({ select: { seen: "x" }, other: { seen: [], of: 1 }, goroutines: { seen: ["a", 3], of: 2, junk: 1 } })).toEqual({ goroutines: { seen: ["a"], of: 2 } });
});
test("the four parts cover all lessons in order", () => {
  expect(parts.flatMap((p) => lessons.slice(p.from - 1, p.to))).toEqual([...lessons]);
});
