"use client";

import { animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useId, useMemo } from "react";
import type { Status } from "@/sim";
import { dwell } from "./narrate";
import type { Session, Size } from "./session";
import { Hatch, hue, SHAPES } from "./shapes";
import { actors, links, signals, stateOf, type Signal } from "./signals";
import { useSize } from "./useSize";

const RIGHT = 20;
const BAR = 14;
/** Half the height of a row for something shared. */
const BOX = 9;
/** Two rows get plenty of room. More of them move closer together. */
const pitchOf = (rows: number) => (rows <= 2 ? 36 : 28);
const heightOf = (rows: number, shared: number) => 32 + (rows - 1) * pitchOf(rows) + (shared ? 34 + (shared - 1) * 25 + 4 : 0) + 24;

/**
 * The recording of a run: a row for each goroutine, and below them one for each thing they share. It is also the scrubber.
 * With enough room, a column beside the names says what everything is doing right now.
 */
export function Trace({ session, size, index, last, speed, playing, onSeek, onToggle }: {
  session: Session; size: Pick<Size, "rows" | "signals">; index: number; last: number; speed: number; playing: boolean; onSeek: (i: number) => void; onToggle: () => void;
}) {
  const shared = useMemo(() => signals(session), [session]);
  const lanes = session.scene.lanes.length;
  const H = heightOf(size.rows, size.signals);
  // The height fits every run that can be shown here. One with fewer rows spreads out a little and sits in the middle.
  const spare = H - heightOf(lanes, shared.length);
  const wider = Math.min(12, spare / (lanes + shared.length));
  const top = 32 + (spare - wider * (lanes + shared.length - 1)) / 2;
  const ROWS = Array.from({ length: lanes }, (_, i) => top + i * (pitchOf(lanes) + wider));
  const below = (i: number) => ROWS.at(-1)! + 34 + wider + i * (25 + wider);
  const [ref, { width: W }] = useSize<SVGSVGElement>(1046, H);
  const wide = W >= 720;
  const NAME = wide ? 38 : 16;
  const STATE = NAME + Math.max(40, ...session.scene.lanes.map((l) => l.goroutine.length * 8), ...shared.map((s) => s.name.length * 8.1)) + (wide ? 18 : 12);
  const LEFT = STATE + (wide ? 172 : 0);
  const reduce = useReducedMotion();
  const hatch = useId();
  const { snapshots } = session.run;
  const n = snapshots.length;
  const cell = (W - LEFT - RIGHT) / n;
  const covered = last < n - 1;
  const x = (i: number) => LEFT + i * cell;
  const final = snapshots[n - 1];
  const snap = snapshots[index];
  const acting = actors(snap.event);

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
    <div style={{ height: H + 1 }} className="trace">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="stage-svg block size-full" aria-hidden="true">
        <defs>
          {session.scene.lanes.map((l) => <g key={l.color} style={hue(l.color)}><Hatch id={`${hatch}${l.color}`} /></g>)}
          <clipPath id={`${hatch}lit`}><motion.rect x="0" y="0" height={H} width={lit} /></clipPath>
        </defs>
        <g opacity="0.36">{record()}</g>
        <g clipPath={`url(#${hatch}lit)`}>{record()}</g>

        {session.scene.lanes.map((lane) => {
          const g = snap.goroutines.find((g) => g.name === lane.goroutine);
          const y = ROWS[lane.row];
          return (
            <g key={lane.goroutine} style={hue(lane.color)}>
              {wide && <path d={SHAPES[lane.color]} transform={`translate(25 ${y})`} fill="var(--c)" />}
              <text className="own" x={NAME} y={y + 5}>{lane.goroutine}</text>
              {wide && <text x={STATE} y={y + 5} style={g && (g.wait || acting.includes(g.id)) ? { fill: "var(--color-ink)", fontWeight: 600 } : undefined}>{stateOf(g, snap)}</text>}
            </g>
          );
        })}
        {shared.map((s, i) => (
          <g key={i}>
            <text className="mono" x={NAME} y={below(i) + 5} style={{ fontSize: 13.5, fill: s.kind === "chan" ? "var(--color-chan)" : undefined }}>{s.name}</text>
            {wide && <text x={STATE} y={below(i) + 5}>{s.spans.find((x) => x.from <= index && index <= x.to)?.now ?? "not made yet"}</text>}
          </g>
        ))}

        {covered && (
          <>
            <rect x={x(last + 1)} y="10" width={W - RIGHT - x(last + 1)} height={H - 20} rx="4" fill="var(--color-stage)" stroke="var(--color-line)" />
            <text textAnchor="middle" x={(x(last + 1) + W - RIGHT) / 2} y={H / 2 + 5}>{W - RIGHT - x(last + 1) > 190 ? "Covered until you predict" : W - RIGHT - x(last + 1) > 96 ? "Predict first" : "?"}</text>
          </>
        )}

        <motion.g style={{ x: head }}>
          <path d={`M0 10V${H - 8}`} stroke="var(--color-ink)" strokeWidth="2" />
          <path d="M-6 3h12v6l-6 6l-6-6z" fill="var(--color-ink)" />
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
                if (s === "ready") return <rect key={i} x={x(i)} y={y - BAR / 2} width={cell + 0.6} height={BAR} fill="var(--c)" />;
                if (s === "blocked") {
                  const stuck = snapshots[i].outcome?.kind === "deadlock";
                  return (
                    <g key={i}>
                      <rect x={x(i)} y={y - BAR / 2} width={cell} height={BAR} fill={`url(#${hatch}${lane.color})`} />
                      <path d={`M${x(i)} ${y - BAR / 2}h${cell}M${x(i)} ${y + BAR / 2}h${cell}`} stroke={stuck ? "var(--color-fault)" : "var(--c)"} strokeWidth="1.5" />
                      {stuck && <path d={`M${x(i + 1) - 2} ${y - 11}v22`} stroke="var(--color-fault)" strokeWidth="4" />}
                    </g>
                  );
                }
                if (states[i - 1] === s) return null;
                return <rect key={i} x={x(i)} y={y - 11} width="3" height="22" fill={s === "panicked" ? "var(--color-fault)" : "var(--c)"} />;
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
            <g key={`${l.from}-${l.to}`} fill="var(--color-chan)" stroke="var(--color-raise)" strokeWidth="2">
              <path d={`M${x1} ${ROWS[l.rows[0]]}L${x2} ${ROWS[l.rows[1]]}`} stroke="var(--color-chan)" strokeWidth="3.5" />
              <circle cx={x1} cy={ROWS[l.rows[0]]} r="5.5" /><circle cx={x2} cy={ROWS[l.rows[1]]} r="5.5" />
            </g>
          );
        })}
        {shared.map((s, i) => <g key={i}>{recorded(s, below(i))}</g>)}
      </>
    );
  }

  /** One shared thing over time, drawn like a logic analyzer: a box for each value, and a line where there is nothing. */
  function recorded({ kind, spans }: Signal, y: number) {
    return spans.filter((s) => s.from <= last).map((s) => {
      const [a, b] = [x(s.from), x(Math.min(s.to, last) + 1)];
      const w = b - a;
      const fits = s.text.length * 7.7 + 6 <= w;
      const text = fits && s.text && (!s.rest || kind === "wg") && <text className="signal-text" textAnchor="middle" x={a + w / 2} y={y + 4.5}>{s.text}</text>;
      if (s.rest) return <g key={s.from}><path className="signal-rest" d={`M${a} ${y + BOX}H${b}`} />{text}</g>;
      return (
        <g key={s.from} style={s.color !== undefined ? hue(s.color) : s.lost ? { "--c": "var(--color-fault)" } as React.CSSProperties : kind === "chan" ? { "--c": "var(--color-chan)" } as React.CSSProperties : undefined}>
          {s.color === undefined && <rect className="signal-box" x={a + 1} y={y - BOX} width={Math.max(2, w - 2)} height={BOX * 2} rx="2" />}
          {!!s.level && <rect className="signal-fill" x={a + 2} y={y + BOX - 1 - (BOX * 2 - 2) * s.level} width={Math.max(1, w - 4)} height={(BOX * 2 - 2) * s.level} />}
          {s.closed && <path d={`M${a + 1.5} ${y - BOX - 2}v${BOX * 2 + 4}`} stroke="var(--c)" strokeWidth="3" />}
          {s.color !== undefined && <rect className="signal-held" x={a + 1} y={y - BOX} width={Math.max(2, w - 2)} height={BOX * 2} rx="2" />}
          {text}
        </g>
      );
    });
  }
}
