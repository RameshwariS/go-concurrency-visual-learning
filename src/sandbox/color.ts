import type { CodeLines, TokenKind } from "@/components/highlight";
import { isKeyword, lex } from "@/sim";

const BUILT_IN = new Set(["int", "int64", "string", "bool", "float64", "error", "any", "byte", "rune", "make", "close", "len", "cap", "true", "false", "nil"]);

/** Colors code while you type, by the same rules the lessons use at build time. */
export function color(text: string, channels: string[]): CodeLines {
  const lines: CodeLines = [[]];
  const add = (part: string, kind: TokenKind) => part.split("\n").forEach((piece, i) => {
    if (i) lines.push([]);
    if (piece) lines.at(-1)!.push([piece, kind]);
  });
  let at = 0;
  for (const t of lex(text)) {
    if (t.t === "eof" || t.t === "nl") continue;
    add(text.slice(at, t.from), "plain");
    const kind: TokenKind = t.t === "comment" ? "comment" : t.v === "chan" || t.v === "<-" || (t.t === "id" && channels.includes(t.v)) ? "channel" : t.t !== "id" ? "plain" : isKeyword(t.v) ? "word" : BUILT_IN.has(t.v) ? "quiet" : "plain";
    add(text.slice(t.from, t.to), kind);
    at = t.to;
  }
  add(text.slice(at), "plain");
  return lines;
}
