import { sourceOf, type Program, type Run, type Stmt } from "@/sim";

/** A program and who ran when, small enough to put in a link. */
export interface Shared { code: string; picks: number[] }

/** The program as plain Go. Goroutine names become short comments, which the sandbox reads back. */
export function plainGo(program: Program): string {
  const { code, at } = sourceOf(program);
  const lines = code.split("\n");
  const visit = (all: Stmt[]): void => all.forEach((s) => {
    if (s.do === "go") {
      const line = lines[at[s.at] - 1];
      const name = String(s.name);
      const called = new RegExp(`\\bgo ${name.replace(/ ?#$/, "")}\\(`).test(line);
      if (typeof s.name === "string" && !name.startsWith("g#") && !called && !line.includes("//")) lines[at[s.at] - 1] = `${line} // ${name}`;
      visit(s.body);
    } else if (s.do === "select") { s.cases.forEach((c) => visit(c.body ?? [])); visit(s.default?.body ?? []); }
    else if (s.do === "if") { visit(s.then); visit(s.else ?? []); }
    else if (s.do === "switch") s.arms.forEach((a) => visit(a.body));
    else if ("body" in s && s.body) visit(s.body);
  });
  visit(program.main);
  return lines.join("\n");
}

const toBase64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const fromBase64 = (s: string) => new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)));

/** Everything stays in the part after `#`, which browsers don't send to the server. */
export const toHash = ({ code, picks }: Shared) => `#code=${toBase64(code)}${picks.length ? `&run=${picks.join(".")}` : ""}`;

export function fromHash(hash: string): Shared | null {
  const m = /^#code=([\w-]+)(?:&run=([\d.]+))?$/.exec(hash);
  if (!m) return null;
  try { return { code: fromBase64(m[1]), picks: m[2] ? m[2].split(".").map(Number) : [] }; } catch { return null; }
}

/** `#try=close` opens a challenge. */
export const challengeOf = (hash: string) => /^#try=([a-z]+)$/.exec(hash)?.[1];

/** The program as a complete file that real Go can run. */
export function wholeFile(code: string): string {
  const body = code.trim();
  if (/^\s*package\s/m.test(body)) return `${body}\n`;
  const plain = body.replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
  const used = ["context", "fmt", "sync", "time"].filter((p) => new RegExp(`\\b${p}\\.`).test(plain));
  const imports = used.length > 1 ? `import (\n${used.map((p) => `\t"${p}"`).join("\n")}\n)\n\n` : used.length ? `import "${used[0]}"\n\n` : "";
  return `package main\n\n${imports}${body}\n`;
}

export const picksOf = (run: Run) => run.choices.map((c) => c.picked);
/** Opens what a lesson is showing right now, in the same order. */
export const sandboxLink = ({ program, run }: { program: Program; run: Run }) => `/sandbox/${toHash({ code: plainGo(program), picks: picksOf(run) })}`;
