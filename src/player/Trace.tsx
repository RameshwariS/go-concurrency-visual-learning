"use client";

import { animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useId } from "react";
import type { Status } from "@/sim";
import { dwell } from "./narrate";
import type { Session } from "./session";
import { hue } from "./shapes";
import { useSize } from "./useSize";

const RIGHT = 20;
/** Two rows get plenty of room. More of them move closer together. */
const rowsFor = (count: number) => Array.from({ length: count }, (_, i) => 36 + i * (count <= 2 ? 42 : 29));

/** The recording of a run, one row per goroutine. It is also the scrubber. */
export function Trace({ session, rows, index, last, speed, playing, onSeek, onToggle }: {
  session: Session; rows: number; index: number; last: number; speed: number; playing: boolean; onSeek: (i: number) => void; onToggle: () => void;
}) {
  const LEFT = Math.max(78, ...session.scene.lanes.map((l) => 28 + l.goroutine.length * 7.6));
  const ROWS = rowsFor(rows);
  const H = ROWS.at(-1)! + 34;
  const [ref, { width: W }] = useSize<SVGSVGElement>(760, H);
  const reduce = useReducedMotion();
  const hatch = useId();
  const { snapshots } = session.run;
  const n = snapshots.length;
  const cell = (W - LEFT - RIGHT) / n;
  const covered = last < n - 1;
  const x = (i: number) => LEFT + i * cell;
  const final = snapshots[n - 1];

  // While it plays, the head runs through each step in the time the step stays up. Otherwise it rests in the middle of one.
  const [from, to] = [x(index), x(index + 1)];
  const head = useMotionValue((from + to) / 2);
  const lit = useMotionValue(to);
  const stay = dwell(session, index) / 1000 / speed;
  useEffect(() => {
    if (reduce) { head.set((from + to) / 2); lit.set(to); return; }
    if (!playing) {
      const runs = [animate(head, (from + to) / 2, { duration: 0.25, ease: "easeOut" }), animate(lit, to, { duration: 0.25, ease: "easeOut" })];
      return () => runs.forEach((r) => r.stop());
    }
    if (head.get() < from - 1 || head.get() > to) head.set(from);
    if (lit.get() < from - 1 || lit.get() > to) lit.set(from);
    const runs = [animate(head, to, { duration: stay, ease: "linear" }), animate(lit, to, { duration: stay, ease: "linear" })];
    return () => runs.forEach((r) => r.stop());
  }, [playing, reduce, from, to, stay, head, lit]);

  return (
    <div style={{ height: H }} className="relative border-t border-line has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-chan [grid-area:trace]">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="stage-svg block size-full" aria-hidden="true">
        <defs>
          <pattern id={hatch} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.5" height="7" fill="var(--color-mute)" /></pattern>
        </defs>

        <clipPath id={`${hatch}lit`}><motion.rect x="0" y="0" height={H} width={lit} /></clipPath>
        <g opacity="0.38">{record()}</g>
        <g clipPath={`url(#${hatch}lit)`}>{record()}</g>
        {session.scene.lanes.map((lane) => <text key={lane.goroutine} className="own" x="18" y={ROWS[lane.row] + 5} style={hue(lane.color)}>{lane.goroutine}</text>)}

        {covered && (
          <>
            <rect x={x(last + 1)} y="14" width={W - RIGHT - x(last + 1)} height={H - 28} rx="8" fill="var(--color-stage)" stroke="var(--color-line)" />
            <text textAnchor="middle" x={(x(last + 1) + W - RIGHT) / 2} y={H / 2 + 5}>{W - RIGHT - x(last + 1) > 190 ? "Covered until you predict" : W - RIGHT - x(last + 1) > 96 ? "Predict first" : "?"}</text>
          </>
        )}

        <motion.g style={{ x: head }}>
          <path d={`M0 14V${H - 14}`} stroke="var(--color-ink)" strokeWidth="2" />
          <path d="M-7 6h14v7l-7 7l-7-7z" fill="var(--color-ink)" />
        </motion.g>
      </svg>
      <input
        type="range" min={0} max={n - 1} step={1} value={index} aria-label="Timeline"
        aria-valuetext={`Step ${index + 1} of ${n}. ${session.says[index].replaceAll("`", "")}`}
        onChange={(e) => onSeek(e.currentTarget.valueAsNumber)}
        onKeyDown={(e) => { if (e.key === " ") { e.preventDefault(); onToggle(); } }}
        className="trace-range absolute top-0 h-full"
        // The thumb is one step wide, so it always sits exactly on the step under the pointer.
        style={{ left: LEFT, width: `calc(100% - ${LEFT + RIGHT}px)`, "--cell": `${cell}px`, "--h": `${H}px` } as React.CSSProperties}
      />
    </div>
  );

  /** Everything that happened. It is drawn twice: faintly for the whole run, and in full up to the head. */
  function record() {
    return (
      <>
        {session.scene.lanes.map((lane) => {
          const y = ROWS[lane.row];
          const id = final.goroutines.findIndex((g) => g.name === lane.goroutine);
          const states = snapshots.map((s): Status | undefined => s.goroutines[id]?.status);
          const born = states.findIndex(Boolean);
          return (
            <g key={lane.goroutine} style={hue(lane.color)}>
              {states.map((s, i) => {
                if (!s || i > last) return null;
                if (s === "ready") return <rect key={i} x={x(i)} y={y - 7} width={cell + 0.6} height="14" fill="var(--c)" />;
                if (s === "blocked") {
                  const stuck = snapshots[i].outcome?.kind === "deadlock";
                  return (
                    <g key={i}>
                      <rect x={x(i)} y={y - 7} width={cell} height="14" fill={`url(#${hatch})`} />
                      <path d={`M${x(i)} ${y - 7}h${cell}M${x(i)} ${y + 7}h${cell}`} stroke={stuck ? "var(--color-fault)" : "var(--c)"} strokeWidth="2" />
                      {stuck && <path d={`M${x(i + 1)} ${y - 11}v22`} stroke="var(--color-fault)" strokeWidth="4" strokeLinecap="round" />}
                    </g>
                  );
                }
                if (states[i - 1] === s) return null;
                return <rect key={i} x={x(i)} y={y - 11} width="4" height="22" rx="2" fill={s === "panicked" ? "var(--color-fault)" : "var(--c)"} />;
              })}
              {lane.from && born <= last && <path d={`M${x(born) + 1} ${ROWS[session.scene.lanes.find((l) => l.goroutine === lane.from!.goroutine)!.row]}V${y}`} stroke="var(--c)" strokeWidth="2" />}
            </g>
          );
        })}

        {/* Reads are open dots and writes are solid ones, so overlapping updates stand out. */}
        {snapshots.map(({ event: e }, i) => {
          if ((e.type !== "read" && e.type !== "write") || i > last) return null;
          const row = session.scene.lanes.find((l) => l.goroutine === final.goroutines[e.g].name)!.row;
          return <circle key={i} cx={x(i + 0.5)} cy={ROWS[row]} r="4.5" fill={e.type === "read" ? "var(--color-bg)" : "var(--color-ink)"} stroke={e.race ? "var(--color-fault)" : "var(--color-ink)"} strokeWidth="2.5" />;
        })}

        {links(session).filter((l) => l.to <= last).map((l) => {
          const [x1, x2] = [x(l.from + 0.5), x(l.to + 0.5)];
          return (
            <g key={`${l.from}-${l.to}`} fill="var(--color-chan)" stroke="var(--color-bg)" strokeWidth="2">
              <path d={`M${x1} ${ROWS[l.rows[0]]}L${x2} ${ROWS[l.rows[1]]}`} stroke="var(--color-chan)" strokeWidth="4" />
              <circle cx={x1} cy={ROWS[l.rows[0]]} r="6" /><circle cx={x2} cy={ROWS[l.rows[1]]} r="6" />
            </g>
          );
        })}
      </>
    );
  }
}

/** Where each value left one goroutine and reached another. With a buffer these are different steps. */
function links({ run, scene }: Session) {
  const row = (g: number) => scene.lanes.find((l) => l.goroutine === run.snapshots.at(-1)!.goroutines[g].name)!.row;
  const put = new Map<number, { i: number; g: number }>();
  const out: { from: number; to: number; rows: [number, number] }[] = [];
  run.snapshots.forEach(({ event: e }, i) => {
    if (e.type === "pass") out.push({ from: i, to: i, rows: [row(e.from), row(e.to)] });
    if (e.type === "put") put.set(e.token.id, { i, g: e.g });
    if (e.type === "take" && put.has(e.token.id)) { const p = put.get(e.token.id)!; out.push({ from: p.i, to: i, rows: [row(p.g), row(e.g)] }); }
  });
  return out;
}
