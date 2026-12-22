import { useEffect, useRef } from "react";
import type { CodeLines } from "@/components/highlight";
import { TOKEN } from "@/components/tokens";
import type { Snapshot } from "@/sim";
import type { Session } from "./session";
import { hue, SHAPES } from "./shapes";

/**
 * The program, with a marker on the line each goroutine has reached. `rows` is the longest version, so switching never moves the page.
 * The sandbox lays its text field over the lines with `children`, and leaves `snap` out while the code can't run.
 */
export function CodePanel({ lines, rows, scrolls, session, snap, wrong, children }: { lines: CodeLines; rows: number; /** Some version has a long line. Leaves room for a scrollbar in all of them. */ scrolls?: boolean; session: Session; snap: Snapshot | null; wrong?: number; children?: React.ReactNode }) {
  const e = snap?.event ?? { type: "start" as const, g: -1 };
  const acting = new Set("g" in e ? [e.g] : []);
  if (e.type === "meet" || e.type === "pass") { acting.add(e.from); acting.add(e.to); }

  // Several goroutines can run the same line at once.
  const marks = new Map<number, { color: number; acting: boolean; blocked: boolean }[]>();
  for (const g of snap?.goroutines ?? []) {
    const label = g.at ?? g.next;
    const over = g.status === "done" || g.status === "stopped";
    if (!label || (over && !acting.has(g.id))) continue;
    const line = session.source.at[label];
    marks.set(line, [...(marks.get(line) ?? []), {
      color: session.scene.lanes.find((l) => l.goroutine === g.name)!.color,
      acting: acting.has(g.id) || e.type === "deadlock",
      blocked: g.status === "blocked",
    }]);
  }
  const blocks = session.run.snapshots.at(-1)!.goroutines.map((g) => g.block);
  // A long program scrolls inside its panel, so keep the running line in view. The page itself never moves.
  const box = useRef<HTMLDivElement>(null);
  const line = [...marks].find(([, all]) => all.some((m) => m.acting))?.[0];
  useEffect(() => {
    const [el, row] = [box.current!, box.current!.querySelector<HTMLElement>("[data-on=acting]")];
    if (!row || el.scrollHeight <= el.clientHeight + 1) return;
    const [top, below] = [row.offsetTop - el.scrollTop, row.offsetTop + row.offsetHeight * 2 - el.scrollTop - el.clientHeight];
    if (top < 0) el.scrollTop += top - row.offsetHeight; else if (below > 0) el.scrollTop += below;
  }, [line, snap]);
  const share = Math.min(3, Math.max(...blocks.map((b) => blocks.filter((o) => o === b).length)));

  return (
    <div ref={box} className="player-code overflow-x-auto font-mono text-[15px] font-medium [font-variant-ligatures:none] @max-[560px]:text-[14px]" data-long={rows > 14 || undefined} style={{ "--rows": rows, "--marks": `${6 + share * 14}px`, "--bar": scrolls ? "15px" : "0px" } as React.CSSProperties} data-edit={children ? true : undefined} {...(children ? {} : { tabIndex: 0, role: "region", "aria-label": "Go code" })}>
      <div className="relative min-w-max">
      {/* One bar per goroutine. It slides along as the goroutine moves from line to line. */}
      {snap?.goroutines.map((g) => {
        const label = g.at ?? g.next;
        const line = label ? session.source.at[label] : 1;
        const color = session.scene.lanes.find((l) => l.goroutine === g.name)!.color;
        const here = marks.get(line);
        const top = here?.find((m) => m.acting) ?? here?.[0];
        return <div key={g.id} className="code-bar" aria-hidden="true" data-on={top?.color === color ? (top.acting ? "acting" : "waiting") : undefined} style={{ ...hue(color), transform: `translateY(${(line - 1) * 100}%)` }} />;
      })}
      {lines.map((tokens, i) => {
        const here = marks.get(i + 1);
        const mark = here?.find((m) => m.acting) ?? here?.[0];
        return (
          <div key={i} className="code-line relative grid min-w-max grid-cols-[42px_var(--marks)_1fr] pr-4 whitespace-pre [tab-size:3] @max-[560px]:grid-cols-[34px_var(--marks)_1fr]"
            style={mark && hue(mark.color)} data-on={mark ? (mark.acting ? "acting" : "waiting") : undefined} data-wrong={wrong === i + 1 || undefined}>
            <span className="pr-2.5 text-right text-[13px] text-mute" aria-hidden="true">{i + 1}</span>
            <span className="flex gap-0.5 pl-0.5" aria-hidden="true">
              {here?.slice(0, 3).map((m) => (
                <svg key={m.color} viewBox="-7 -7 14 14" className="h-[1lh] w-3 flex-none overflow-visible" style={hue(m.color)}>
                  <path d={SHAPES[m.color]} fill={m.blocked ? "none" : "var(--c)"} stroke="var(--c)" strokeWidth={m.blocked ? 2 : 0} />
                </svg>
              ))}
            </span>
            <span>{tokens.length ? tokens.map(([text, kind], k) => <span key={k} className={TOKEN[kind]}>{text}</span>) : " "}</span>
          </div>
        );
      })}
      {children}
      </div>
    </div>
  );
}
