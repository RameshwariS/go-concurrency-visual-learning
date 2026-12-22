import type { Plan } from "@/sim";

/** Whoever comes first in this list and can run goes next. */
export const first = (...names: string[]): Plan => (ready) => names.find((n) => ready.includes(n));

/** Goroutines take turns, one step each. `main` goes first when it can, unless `equal` is set. */
export const turns = (equal = false): Plan => (ready, { last }) => {
  if (!equal && ready.includes("main")) return "main";
  const at = ready.indexOf(last);
  // `ready` is in the order they were started, so this goes around in a circle.
  return at >= 0 ? ready[(at + 1) % ready.length] : (ready.find((n) => n > last) ?? ready[0]);
};

/** Follows a script such as "main*3 w1 w2", one name for each time Go has a choice. Afterwards `then` decides. */
export const script = (text: string, then?: Plan): Plan => {
  const names = text.split(" ").flatMap((part) => { const [name, n = "1"] = part.split("*"); return Array<string>(Number(n)).fill(name.replaceAll("_", " ")); });
  return (ready, now) => (now.turn < names.length ? names[now.turn] : then?.(ready, now));
};
