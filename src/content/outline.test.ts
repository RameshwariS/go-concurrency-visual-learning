import { describe, expect, test } from "vitest";
import { anchor, kindOf } from "./anchor";
import { lessons } from "./lessons";
import { outline } from "./outline";

test("an address keeps only letters, digits and dashes", () => { expect(anchor("Starting order isn’t running order")).toBe("starting-order-isnt-running-order"); });

describe.each(lessons.map((l) => l.slug))("%s", (slug) => {
  const stops = outline(slug);
  test("every stop has its own address", () => { expect(new Set(stops.map((s) => s.id)).size).toBe(stops.length); });
  test("it has the same parts as the other lessons", () => {
    expect(stops[0].title).toMatch(/^Picture /);
    expect(stops[1].title).toBe("The code, piece by piece");
    expect(stops[2].sim).toBeDefined();
    expect(stops.filter((s) => kindOf(s.title) === "mistake")).toHaveLength(1);
    expect(kindOf(stops.at(-1)!.title)).toBe("recap");
  });
});
