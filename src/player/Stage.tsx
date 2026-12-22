"use client";

import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { Fragment } from "react";
import type { Goroutine, Label, Snapshot, Val } from "@/sim";
import type { Lane, Thing } from "@/scenarios/types";
import { geometry, pitch } from "./layout";
import { waitingFor } from "./narrate";
import type { Session } from "./session";
import { hue, SHAPES } from "./shapes";
import { useSize } from "./useSize";

const BEND = 22;
const PILL = 36;
/** Average width of a bold 15px character. */
const pillWidth = (name: string) => 50 + name.length * 8;
const INK = { "--c": "var(--color-ink)", "--on": "var(--color-bg)" } as React.CSSProperties;

export function Stage({ session, snap, speed, tall }: { session: Session; snap: Snapshot; speed: number; tall: number }) {
  const [ref, { width, height }] = useSize<SVGSVGElement>(760, tall);
  const setting = Object.values(session.params).join() + session.scene.lanes.length;
  return (
    <svg ref={ref} viewBox={`0 0 ${width} ${height}`} className={`stage-svg block size-full ${width < 310 ? "tiny" : ""}`} role="img" aria-label={describe(snap)}>
      {/* A new size or program starts from its own positions, so nothing slides in from the old ones. */}
      <Drawing key={`${width}x${height}/${setting}`} session={session} snap={snap} speed={speed} W={width} H={height} tight={height < tall} />
    </svg>
  );
}

const describe = (snap: Snapshot) =>
  snap.goroutines.map((g) => `${g.name} is ${g.wait ? waitingFor(g.wait, snap.channels[g.wait.on[0]]?.cap) : g.status === "ready" ? "running" : g.status}`).join(". ") + ".";

interface Chip { id: string; text: Val; by: number; x: number; y: number; from?: { x: number; y: number }; h?: number }
const chipWidth = (text: Val, h = 30) => Math.max(h, 14 + String(text).length * (h < 26 ? 7.6 : 8.5));

function Drawing({ session, snap, speed, W, H, tight }: { session: Session; snap: Snapshot; speed: number; W: number; H: number; tight: boolean }) {
  const { scene, run } = session;
  const reduce = useReducedMotion();
  const travel: Transition = reduce ? { duration: 0 } : { duration: 0.55 / speed, ease: [0.5, 0, 0.2, 1] };
  const fade: Transition = reduce ? { duration: 0 } : { duration: 0.25 / speed };
  const last = run.snapshots.at(-1)!;

  const caps = Object.fromEntries(Object.values(last.channels).map((c) => [c.name, c.cap]));
  const geo = geometry(scene, caps, tight);
  // Extra room is split above and below.
  const shift = Math.max(0, (H - geo.height) / 2);
  const Y = geo.rows.map((y) => y + shift);
  const cy = (t: Thing) => geo.y(t) + shift;
  const bottom = Y.length - 1;
  const deadlocked = snap.outcome?.kind === "deadlock";
  const e = snap.event;

  const laneOf = (name: string) => scene.lanes.find((l) => l.goroutine === name)!;
  const start = (l: Lane): number => (l.from ? laneOf(l.from.goroutine).stations.find((s) => s.at === l.from!.at)!.x : l.stations[0].x) * W;
  const end = (l: Lane) => Math.max(...l.stations.map((s) => s.x)) * W;
  const parentRow = (l: Lane) => (l.from ? laneOf(l.from.goroutine).row : l.row);
  const xAt = (l: Lane, name: string, at: Label | null) => {
    const x = at ? l.stations.find((s) => s.at === at)!.x * W : start(l);
    const room = pillWidth(name) / 2 + 6;
    return Math.max(room, Math.min(W - room, x));
  };
  const xOf = (g: Goroutine) => xAt(laneOf(g.name), g.name, g.at);
  /** Loops go back, so the trail shows the furthest point reached. */
  const reached = (g: Goroutine) => Math.max(...run.snapshots.slice(0, snap.index + 1).flatMap((s) => (s.goroutines[g.id] ? [xOf(s.goroutines[g.id])] : [])));
  const born = (l: Lane) => snap.goroutines.find((g) => g.name === l.goroutine);

  /** A buffer is as wide as the longest value that ever sits in it. */
  const gateHalf = (t: Thing) => Math.max(25, ...run.snapshots.flatMap((s) => s.channels[t.name]?.buffer.filter((k) => k.by >= 0).map((k) => chipWidth(k.value) / 2 + 6) ?? []));

  const thingAt = (x: number, row: number) => scene.things.find((t) => Math.abs(t.x - x) < 0.06 && (t.gap === row || t.gap === row - 1));
  /** Values are held on the side of the nearest shared thing, and labels go on the other side. */
  const inward = (l: Lane, x: number) => {
    if (l.row === 0) return 1;
    if (l.row === bottom && !scene.empty) return -1;
    const thing = thingAt(x, l.row);
    if (thing) return thing.gap === l.row ? 1 : -1;
    // Elsewhere, labels keep to one side: away from the gap with more in it.
    const beside = (gap: number) => scene.things.filter((t) => t.gap === gap && l.stations.some((s) => Math.abs(s.x - t.x) < 0.01)).length;
    return beside(l.row) > beside(l.row - 1) ? 1 : -1;
  };
  const handOf = (g: Goroutine) => { const l = laneOf(g.name); const x = xOf(g); return { x, y: Y[l.row] + inward(l, x / W) * 37 }; };

  const uses = (g: Goroutine, t: Thing) =>
    (g.wait?.on.includes(t.name) ?? false) ||
    ((e.type === "meet" || e.type === "pass") && e.ch === t.name && (e.from === g.id || e.to === g.id)) ||
    ((e.type === "put" || e.type === "take" || e.type === "zero") && e.ch === t.name && e.g === g.id) ||
    (e.type === "lock" && e.mu === t.name && e.g === g.id) || (e.type === "wg.pass" && e.wg === t.name && e.g === g.id);

  const chips: Chip[] = [];
  for (const g of snap.goroutines) if (g.hand && g.status !== "done") {
    const mem = e.type === "read" && e.g === g.id && scene.things.find((t) => t.name === e.mem);
    chips.push({ id: `${g.hand.id}`, text: g.hand.value, by: g.hand.by, ...handOf(g), from: mem ? { x: mem.x * W, y: cy(mem) } : undefined });
  }
  for (const t of scene.things) {
    const x = t.x * W;
    snap.channels[t.name]?.buffer.forEach((token, i) => {
      if (token.by < 0) return;
      const cap = caps[t.name];
      const slot = (i - (cap - 1) / 2) * pitch(cap);
      chips.push({ id: `${token.id}`, text: token.value, by: token.by, x, y: cy(t) + (t.flow === "down" ? -slot : slot), h: Math.min(30, pitch(cap) - 4), from: e.type === "put" && e.token.id === token.id ? handOf(snap.goroutines[e.g]) : undefined });
    });
    if (e.type === "write" && e.mem === t.name) chips.push({ id: `${e.token.id}`, text: e.token.value, by: e.g, x, y: cy(t), from: handOf(snap.goroutines[e.g]) });
    const more = e.type === "wg.done" && e.wg === t.name ? "−1" : (e.type === "wg.add" && e.wg === t.name) || (e.type === "spawn" && t.kind === "wg" && snap.waitGroups[t.name]?.count > (run.snapshots[snap.index - 1].waitGroups[t.name]?.count ?? 0)) ? "+1" : "";
    if (more && "g" in e) chips.push({ id: `count${snap.index}`, text: more, by: e.g, x, y: cy(t) - 30, from: handOf(snap.goroutines[e.g]), h: 24 });
  }

  return (
    <>
      {session.timed && <text x="16" y="24" style={{ fontWeight: 600 }}>{snap.now} ms</text>}

      <g fill="none" stroke="var(--color-line)" strokeWidth="4" strokeLinecap="round">
        {scene.lanes.map((l) => <motion.path key={l.goroutine} d={track(l)} initial={false} animate={{ opacity: born(l) ? 1 : 0 }} transition={fade} />)}
        {/* Dots mark a lane with nobody on it. */}
        {scene.lanes.filter((l) => l.from).map((l) => <motion.path key={l.goroutine} d={`M${start(l) + BEND} ${Y[l.row]}H${end(l)}`} strokeDasharray="1 11" initial={false} animate={{ opacity: born(l) ? 0 : 1 }} transition={fade} />)}
        {scene.empty && !deadlocked && <path d={`M${0.2 * W} ${Y[1]}H${0.72 * W}`} strokeDasharray="1 11" />}
      </g>

      {/* Lower lanes first, so the branch of a nearer one is drawn over theirs. */}
      {[...scene.lanes].sort((a, b) => b.row - a.row).map((l) => {
        const g = born(l);
        return (
          <g key={l.goroutine} style={hue(l.color)}>
            <motion.path d={track(l)} fill="none" stroke="var(--c)" strokeWidth="4" strokeLinecap="round" initial={false}
              animate={{ pathLength: g ? progress(l, reached(g)) : 0, pathSpacing: 2, opacity: g ? 1 : 0 }} transition={travel} />
            {W >= 310 && l.from && !l.unlabeled && <motion.text x={start(l) + BEND} y={Y[l.row] - 18} initial={false} animate={{ opacity: g ? 0 : 1 }} transition={fade}>not started yet</motion.text>}
          </g>
        );
      })}

      {/* These are functions, not components: a component made during render would lose its animation state. */}
      {scene.things.map((t) => <Fragment key={t.name}>{arms(t)}</Fragment>)}
      {scene.lanes.map((l) => <Fragment key={l.goroutine}>{labels(l)}</Fragment>)}
      {scene.things.map((t) => <Fragment key={t.name}>{body(t)}</Fragment>)}

      {scene.empty && !deadlocked && <text textAnchor="middle" x={0.46 * W} y={Y[1] + 30}>{scene.empty}</text>}

      <AnimatePresence initial={false}>
        {chips.map(({ id, text, by, x, y, from, h = 30 }) => {
          const color = by < 0 ? undefined : laneOf(last.goroutines[by].name).color;
          const s = String(text);
          const w = chipWidth(text, h);
          return (
            <motion.g key={id} style={color === undefined ? INK : hue(color)} initial={{ x: from?.x ?? x, y: from?.y ?? y, opacity: from ? 1 : 0 }} animate={{ x, y, opacity: 1 }} exit={{ opacity: 0 }} transition={travel}>
              <motion.rect initial={false} animate={{ x: -w / 2, y: -h / 2, width: w, height: h }} transition={travel} rx={color ? 5 : h / 2} fill="var(--c)" />
              <text className="mono" textAnchor="middle" y={h < 26 ? 4.5 : 5} style={{ fill: "var(--color-on)", fontWeight: 600, fontSize: h < 26 ? 12.5 : undefined }}>{s}</text>
            </motion.g>
          );
        })}
      </AnimatePresence>

      {deadlocked && session.cycle && loop()}

      {scene.lanes.map((l) => {
        const g = born(l);
        const w = pillWidth(l.goroutine);
        return (
          <g key={l.goroutine} style={hue(l.color)}>
            <motion.g className="pill" data-status={g?.status ?? "ready"} data-frozen={deadlocked || undefined} initial={false}
              animate={{ x: g ? xOf(g) : start(l), y: g || !l.from ? Y[l.row] : Y[parentRow(l)], opacity: g ? 1 : 0 }} transition={travel}>
              <rect className="halo" x={-w / 2} y={-PILL / 2} width={w} height={PILL} rx={PILL / 2} />
              <rect className="body" x={-w / 2} y={-PILL / 2} width={w} height={PILL} rx={PILL / 2} />
              <path className="mark" d={SHAPES[l.color]} transform={`translate(${17 - w / 2})`} />
              <text x={30 - w / 2} y="5">{l.goroutine}</text>
            </motion.g>
          </g>
        );
      })}
    </>
  );

  /** Bridges between a goroutine and the thing it is using or waiting for. */
  function arms(t: Thing) {
    const x = t.x * W;
    const half = geo.half(t);
    const joined = (e.type === "meet" || e.type === "pass") && e.ch === t.name;
    // Farther goroutines first, so nearer ones cover their arms.
    const lanes = [...scene.lanes].sort((a, b) => Math.abs(b.row - t.gap - 0.5) - Math.abs(a.row - t.gap - 0.5));
    return (
      <g className={joined ? "joined" : undefined}>
        {lanes.map((l) => {
          const g = born(l);
          const on = !!g && uses(g, t);
          const above = l.row <= t.gap;
          // In a select the goroutine stands between its channels, so the arm ends on the lane.
          const away = !!g && Math.abs(xOf(g) - x) > 30;
          const reach = away ? 2 : PILL / 2;
          const [top, low] = above ? [Y[l.row] + reach, cy(t) - half] : [cy(t) + half, Y[l.row] - reach];
          return (
            <Fragment key={l.goroutine}>
              <motion.rect className="arm" x={x - 21} y={top} width="42" height={low - top} style={{ ...hue(l.color), originY: above ? 1 : 0 }}
                initial={false} animate={{ scaleY: on ? 1 : 0, opacity: on ? 1 : 0 }} transition={reduce ? travel : { duration: 0.35 / speed, ease: [0.2, 0.7, 0.2, 1] }} />
              {on && away && <path d={`M${xOf(g)} ${Y[l.row]}H${x}`} style={hue(l.color)} stroke="var(--c)" strokeWidth="4" strokeDasharray="5 5" fill="none" />}
            </Fragment>
          );
        })}
      </g>
    );
  }

  /** A channel, lock, counter or variable, with its name beside it. */
  function body(t: Thing) {
    const x = t.x * W;
    const y = cy(t);
    const half = geo.half(t);
    const ch = snap.channels[t.name];
    const visible = t.kind === "chan" ? !!ch : true;
    const joined = (e.type === "meet" || e.type === "pass") && e.ch === t.name;
    const holder = t.kind === "mutex" ? (snap.mutexes[t.name]?.holder ?? null) : null;
    const wide = t.kind === "mem" ? 30 : t.kind === "wg" ? 24 : t.kind === "mutex" ? 20 : gateHalf(t);
    const racing = t.kind === "mem" && run.snapshots.slice(0, snap.index + 1).some((s) => (s.event.type === "read" || s.event.type === "write") && s.event.mem === t.name && s.event.race);
    const { text, bad } = sub();
    const spot = place();
    return (
      <motion.g initial={false} animate={{ opacity: visible ? 1 : 0 }} transition={fade} className={joined ? "joined" : undefined} style={holder !== null ? hue(laneOf(last.goroutines[holder].name).color) : undefined}>
        {t.kind === "chan" && (
          <>
            <rect className="gate" data-state={ch?.state} x={x - wide} y={y - half} width={wide * 2} height={half * 2} rx={caps[t.name] ? 8 : 6} />
            {ch?.state === "closed" && <path className="shut" d={`M${x - wide} ${y - half - 5}V${y + half + 5}M${x + wide} ${y - half - 5}V${y + half + 5}`} />}
          </>
        )}
        {t.kind === "mutex" && (
          <g className="box" data-held={holder !== null || undefined}>
            <rect x={x - 20} y={y - 20} width="40" height="40" rx="10" />
            <path d={holder === null ? `M${x - 5} ${y - 2}v-4.5a5 5 0 0 1 9.6-2` : `M${x - 5} ${y - 2}v-4a5 5 0 0 1 10 0v4`} />
            <path className="solid" d={`M${x - 8} ${y - 2}h16v10h-16z`} />
          </g>
        )}
        {(t.kind === "wg" || t.kind === "mem") && (
          <g className="box" data-bad={racing || undefined}>
            <rect x={x - wide} y={y - half} width={wide * 2} height={half * 2} rx={t.kind === "wg" ? half : 6} />
            <text className="mono" textAnchor="middle" x={x} y={y + 6} style={{ fontSize: 17, fontWeight: 600, fill: "var(--color-ink)" }}>{String(t.kind === "wg" ? (snap.waitGroups[t.name]?.count ?? 0) : snap.memory[t.name]?.value)}</text>
          </g>
        )}
        <text x={x + spot.side * (wide + 11)} y={!spot.side ? (t.kind === "chan" && !t.role ? y - half - 6 : y + half + 15) : spot.short ? y + 5 : y - 2} textAnchor={!spot.side ? "middle" : spot.side < 0 ? "end" : "start"} className="mono" stroke={spot.side ? undefined : "var(--color-stage)"} strokeWidth="5" strokeLinejoin="round" style={{ paintOrder: "stroke", fill: t.kind === "chan" ? "var(--color-chan)" : "var(--color-ink)", fontWeight: 600, fontSize: !spot.side ? 12.5 : tight ? 15 : 16 }}>{title()}</text>
        {!spot.short && <text x={x + spot.side * (wide + 11)} y={y + 16} textAnchor={spot.side < 0 ? "end" : "start"} style={bad ? { fill: "var(--color-fault)", fontWeight: 600 } : undefined}>{text}</text>}
      </motion.g>
    );

    function title() { return t.role === "timer" ? "time.After" : t.name.replace(/ \d+$/, ""); }
    function sub(): { text: string; bad?: boolean } {
      const due = snap.timers.find((x) => x.ch === t.name)?.due;
      if (deadlocked && session.waits.some((w) => w.on === t.name && !w.needs.length)) {
        const stuck = session.waits.find((w) => w.on === t.name)!;
        return { text: stuck.kind === "send" ? "no one left to receive" : stuck.kind === "recv" ? "no one left to send" : "no one can free it", bad: true };
      }
      if (t.kind === "mem") return racing ? { text: "data race", bad: true } : { text: "shared" };
      if (t.kind === "wg") return { text: "counter" };
      if (t.kind === "mutex") return { text: holder === null ? "unlocked" : `held by ${last.goroutines[holder].name}` };
      if (t.role === "ctx") return { text: ch?.state === "closed" ? "closed" : due !== undefined ? `closes at ${due} ms` : "open" };
      if (t.role === "timer") return { text: due !== undefined ? `fires at ${due} ms` : "fired" };
      if (ch?.state === "nil") return { text: "nil" };
      if (ch?.state === "closed") return { text: ch.buffer.length ? `closed, ${ch.buffer.length} left` : "closed" };
      const cap = caps[t.name];
      return { text: cap ? `${ch?.buffer.length ?? 0} of ${cap} ${W < 340 ? "" : cap > 1 ? "slots " : "slot "}used` : "no buffer" };
    }
    /** The side with room for the label. Without room for both lines only the name is shown, and without room on either side it goes above or below. */
    function place(): { side: number; short: boolean } {
      const gap = wide + 11;
      const name = title().length * (tight ? 9 : 9.6);
      const full = Math.max(name, text.length * 7.3);
      const walls = [
        ...scene.things.filter((o) => o !== t && o.gap === t.gap).map((o) => o.x * W),
        ...scene.lanes.filter((l) => l.from && Math.min(l.row, parentRow(l)) <= t.gap && Math.max(l.row, parentRow(l)) > t.gap).map((l) => start(l) + 18),
      ];
      const room = (side: number) => Math.min(side > 0 ? W - 4 - x : x - 4, ...walls.map((w) => (w - x) * side).filter((d) => d > 0).map((d) => d - 27)) - gap;
      // A goroutine that waits for itself gets an arrow leaving to the right.
      const sides = t.label === "left" || (session.cycle?.length === 1 && session.cycle[0].on === t.name) ? [-1, 1] : [1, -1];
      for (const need of [full, name]) for (const side of sides) if (room(side) >= need) return { side, short: need !== full };
      return { side: 0, short: true };
    }
  }

  /** What each position on a lane does. Where two would overlap, the current one wins. */
  function labels(l: Lane) {
    const g = born(l);
    const char = W < 310 ? 7.6 : 8.5;
    const middle = l.row > 0 && (l.row < bottom || !!l.unlabeled);
    const wait = g ? note(g) : "";
    const bad = g?.status === "panicked" || deadlocked;
    const slots: { x: number; text: string; here: boolean; note?: boolean; rank: number }[] = [];
    const xs = [...new Set(l.stations.map((s) => s.x))];
    for (const sx of xs) {
      const same = l.stations.filter((s) => s.x === sx);
      const now = same.find((s) => g && s.at === g.at);
      const text = (now ?? same[0]).text;
      const inline = !!now && !!wait && middle;
      if (inline && l.unlabeled) continue;
      // In a drawn deadlock the arrows run through this gap, and they already say what this goroutine waits for.
      if (inline && deadlocked && session.cycle!.length > 1 && scene.things.some((t) => t.gap === (inward(l, sx) > 0 ? l.row - 1 : l.row) && session.cycle!.some((c) => c.on === t.name))) continue;
      if (inline) slots.push({ x: sx * W, text: wait, here: true, note: true, rank: 0 });
      else if (text && !l.unlabeled) slots.push({ x: sx * W, text, here: !!now, rank: now ? 0 : thingAt(sx, l.row) ? 1 : 2 });
    }
    const shown: typeof slots = [];
    const width = (s: (typeof slots)[number]) => s.text.length * (s.note ? 7.2 : char);
    for (const s of [...slots].sort((a, b) => a.rank - b.rank)) {
      s.x = Math.max(width(s) / 2 + 3, Math.min(W - width(s) / 2 - 3, s.x));
      if (shown.every((o) => Math.abs(o.x - s.x) > (width(o) + width(s)) / 2 + 5)) shown.push(s);
    }
    const side = (x: number) => -inward(l, x / W);
    const x = g ? xOf(g) : 0;
    const w = wait.length * 7.2;
    return (
      <g style={hue(l.color)}>
        <motion.g initial={false} animate={{ opacity: g ? 1 : 0 }} transition={fade}>
          {shown.map((s) => (
            <text key={`${s.x}`} className={s.note ? "own" : "mono"} textAnchor="middle" x={s.x} y={Y[l.row] + (side(s.x) < 0 ? (Y.length > 3 ? -28 : -32) : l.row === bottom ? 42 : 34)} style={s.note && bad ? { fill: "var(--color-fault)" } : undefined}>{s.text}</text>
          ))}
        </motion.g>
        {/* Lanes that run the same code are close together, so their notes go on the lane itself. */}
        {g && wait && l.unlabeled && l.row > 0 && x + pillWidth(l.goroutine) / 2 + 12 + w < W && (
          <text className="own" x={x + pillWidth(l.goroutine) / 2 + 9} y={Y[l.row] + 5} stroke="var(--color-stage)" strokeWidth="8" strokeLinejoin="round" style={{ paintOrder: "stroke", ...(bad ? { fill: "var(--color-fault)" } : {}) }}>{wait}</text>
        )}
        {g && wait && !middle && (
          <motion.text key={wait} className="own" textAnchor="middle" x={Math.max(w / 2 + (session.timed && !l.row ? 68 : 8), Math.min(W - w / 2 - 8, x))} y={l.row ? Y[l.row] + 64 : Y[0] - 56}
            style={bad ? { fill: "var(--color-fault)" } : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={reduce ? fade : { ...fade, delay: 0.3 / speed }}>{wait}</motion.text>
        )}
      </g>
    );
  }

  function note(g: Goroutine) {
    if (g.wait?.kind === "sleep") return `sleeping until ${snap.timers.find((t) => t.g === g.id)?.due} ms`;
    if (g.wait) return waitingFor(g.wait, snap.channels[g.wait.on[0]]?.cap);
    return g.status === "stopped" ? "stopped" : g.status === "panicked" ? "panicked" : "";
  }

  /** The lane itself. A started goroutine branches off the lane that started it. */
  function track(l: Lane) {
    const x = start(l);
    if (!l.from) return `M${x} ${Y[l.row]}H${end(l)}`;
    const down = l.row > parentRow(l) ? 1 : -1;
    return `M${x} ${Y[parentRow(l)]}V${Y[l.row] - down * BEND}Q${x} ${Y[l.row]} ${x + BEND} ${Y[l.row]}H${end(l)}`;
  }
  /** How much of the lane lies behind x, from 0 to 1. */
  function progress(l: Lane, x: number) {
    const from = start(l);
    if (!l.from) return (x - from) / (end(l) - from);
    const drop = Math.abs(Y[l.row] - Y[parentRow(l)]) - BEND;
    const bend = BEND * 1.6232;
    const done = x <= from + BEND ? drop + bend * 0.6 : drop + bend + (x - from - BEND);
    return Math.min(1, done / (drop + bend + end(l) - from - BEND));
  }

  /** Draws who waits on whom: goroutine, the thing it waits for, the line that would free it, and back. */
  function loop() {
    // Each stroke is hidden until its turn, because a round cap shows as a dot even at length 0.
    const draw = (i: number) => {
      const delay = (0.3 + i * 0.5) / speed;
      return {
        initial: { pathLength: 0, pathSpacing: 2, opacity: 0 }, animate: { pathLength: 1, pathSpacing: 2, opacity: 1 },
        transition: reduce ? { duration: 0 } : { duration: 0.6 / speed, delay, ease: "easeInOut" as const, opacity: { duration: 0.01, delay } },
      };
    };
    return (
      <g fill="none" stroke="var(--color-fault)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        {session.cycle!.map((edge, i) => {
          const t = scene.things.find((t) => t.name === edge.on)!;
          const next = session.cycle![(i + 1) % session.cycle!.length].g;
          const need = edge.needs.find((n) => n.g === next) ?? edge.needs[0];
          const owner = snap.goroutines[need.g];
          const lane = laneOf(owner.name);
          const [tx, ty, half] = [t.x * W, cy(t), geo.half(t)];
          const [sx, px, y] = [lane.stations.find((s) => s.at === need.at)!.x * W, xOf(owner), Y[lane.row]];
          const v = Math.sign(y - ty);
          const out = Math.sign(sx - tx) || 1;
          const wide = t.kind === "chan" ? gateHalf(t) + 2 : t.kind === "mem" ? 32 : t.kind === "wg" ? 26 : 22;
          // In a loop of several, each arrow leaves on the side of the lane it goes to, so they don't cross the other things.
          const far = Math.abs(sx - tx) >= (session.cycle!.length > 1 ? 40 : wide + 26);
          const turn = ty + v * (half + 9);
          const lead = session.cycle!.length > 1 && far ? `M${tx + out * 10} ${ty + v * (half + 2)}Q${tx + out * 10} ${turn} ${tx + out * 18} ${turn}H${sx - out * 12}Q${sx} ${turn} ${sx} ${turn + v * 12}V${y - v * 14}` : !far ? `M${tx + out * 14} ${ty + v * (half + 3)}V${y - v * 14}` : `M${tx + out * wide} ${ty}H${sx - out * 26}Q${sx} ${ty} ${sx} ${ty + v * 26}V${y - v * 14}`;
          const tip = far ? sx : tx + out * 14;
          const edgeOfPill = px + (pillWidth(owner.name) / 2 + 12) * Math.sign(tip - px);
          const head = Math.sign(edgeOfPill - tip) * 9;
          const walk = Math.abs(tip - px) > pillWidth(owner.name) / 2 + 26;
          return (
            <g key={i}>
              <motion.path d={lead} {...draw(i * 2)} />
              <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={reduce ? { duration: 0 } : { duration: 0.15, delay: (0.8 + i) / speed }}>
                <path d={`M${tip - 8} ${y - v * 22}L${tip} ${y - v * 13}L${tip + 8} ${y - v * 22}`} />
                {walk && <circle cx={tip} cy={y} r="7" fill="var(--color-stage)" />}
              </motion.g>
              {walk && <motion.path d={`M${tip - 9 * Math.sign(tip - px)} ${y}H${edgeOfPill}m${-head} -8l${head} 8l${-head} 8`} {...draw(i * 2 + 1)} />}
            </g>
          );
        })}
        {scene.cycle && (
          <motion.g stroke="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={reduce ? { duration: 0 } : { delay: 1.4 / speed, duration: 0.3 }}>
            {scene.cycle.map((line, i) => <text key={i} textAnchor="middle" x={0.57 * W} y={cy(scene.things[0]) + 48 + i * 20} style={{ fill: "var(--color-fault)", fontWeight: 600 }}>{line}</text>)}
          </motion.g>
        )}
      </g>
    );
  }
}
