import type { Label, Program } from "./types";

export interface Source {
  /** The code as the learner sees it, without tags. */
  code: string;
  lines: string[];
  /** Label to 1-based line number. */
  at: Record<Label, number>;
}

export const sourceOf = (p: Program): Source => (p.at ? { code: p.source, lines: p.source.split("\n"), at: p.at } : parseSource(p.source));

const TAG = /\s*\/\/@([\w.,-]+)\s*$/;

/** Splits `ch <- n //@send` into code and labels. A line may carry several. */
export function parseSource(source: string): Source {
  const at: Record<Label, number> = {};
  const lines = source.replace(/^\n+|\s+$/g, "").split("\n").map((line, i) => {
    const m = TAG.exec(line);
    if (!m) return line;
    for (const label of m[1].split(",")) {
      if (at[label]) throw new Error(`Label "${label}" is on lines ${at[label]} and ${i + 1}`);
      at[label] = i + 1;
    }
    return line.slice(0, m.index);
  });
  return { code: lines.join("\n"), lines, at };
}
