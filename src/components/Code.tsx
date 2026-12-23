import type { CodeLines } from "./highlight";
import { TOKEN } from "./tokens";

/** Colored lines of Go. `numbers` adds a column for them, as in the players. */
export function Code({ lines, numbers }: { lines: CodeLines; numbers?: boolean }) {
  return lines.map((tokens, i) => (
    <span key={i} className={numbers ? "grid grid-cols-[2.4em_1fr]" : "block"}>
      {numbers && <span className="text-mute select-none" aria-hidden="true">{i + 1}</span>}
      <span>{tokens.length ? tokens.map(([text, kind], k) => <span key={k} className={TOKEN[kind]}>{text}</span>) : " "}</span>
    </span>
  ));
}
