"use client";

import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform, type Transition } from "motion/react";
import { Fragment, useEffect, useId, useState } from "react";
import type { Goroutine, Label, Snapshot, Val } from "@/sim";
import type { Lane, Thing } from "@/scenarios/types";
import { geometry, pitch } from "./layout";
import { waitingFor } from "./narrate";
import type { Session } from "./session";
import { Hatch, hue, PILL, PillFace, pillWidth } from "./shapes";
import { actors } from "./signals";
import { useSize } from "./useSize";

const WALK: [number, number, number, number] = [0.5, 0, 0.2, 1];
const BEND = 22;
/** Everything on the stage has the same small corners. */
const R = 8;
/** How thick the floors are. */
const SLAB = 8;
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

interface Point { x: number; y: number }
/** A value on the stage. With `route`, it leaves from the first point once its goroutine has arrived, and passes the others. */
interface Chip extends Point { id: string; text: Val; by: number; route?: Point[]; h?: number; /** Pushes against a channel that won't take it: 1 is down, -1 is up. */ nudge?: number }
const chipWidth = (text: Val, h = 30) => Math.max(h, 14 + String(text).length * (h < 26 ? 7.6 : 8.5));

function Drawing({ session, snap, speed, W, H, tight }: { session: Session; snap: Snapshot; speed: number; W: number; H: number; tight: boolean }) {
  const { scene, run } = session;
  const reduce = useReducedMotion();
  const travel: Transition = reduce ? { duration: 0 } : { duration: 0.42 / speed, ease: WALK };
  const fade: Transition = reduce ? { duration: 0 } : { duration: 0.25 / speed };
  // Values only fly when the run moves on by one step. After a jump, everything goes straight to its place.
  const [seen, setSeen] = useState({ index: snap.index, forward: false });
  if (seen.index !== snap.index) setSeen({ index: snap.index, forward: snap.index === seen.index + 1 });
  const before = seen.forward && !reduce ? run.snapshots[snap.index - 1] : undefined;
  const last = run.snapshots.at(-1)!;
  const hatch = useId();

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
  /** Where a goroutine holds a value: next to its lane, or on it when another lane is too close to tell whose value it is. */
  const handOf = (g: Goroutine) => {
    const l = laneOf(g.name);
    const x = xOf(g);
    const crowded = [Y[l.row - 1], Y[l.row + 1]].some((y) => Math.abs(y - Y[l.row]) < 72);
    return crowded ? { x: Math.max(17, x - pillWidth(g.name) / 2 - 20), y: Y[l.row] } : { x, y: Y[l.row] + inward(l, x / W) * 37 };
  };
  const pillOf = (id: number) => ({ x: xOf(snap.goroutines[id]), y: Y[laneOf(last.goroutines[id].name).row] });
  const spotOf = (name: string) => { const t = scene.things.find((t) => t.name === name); return t && { x: t.x * W, y: cy(t) }; };

  /** The ceiling between two floors. Whatever goroutines share is built into it. */
  const ceiling = (row: number) => (Y[row] + Y[row + 1]) / 2;

  /** The goroutines this step is about. */
  const acting = new Set(actors(e));
  // One thing at a time: first the goroutine walks to its line, then it uses the channel, then the others notice.
  const walked = !!before && [...acting].some((id) => before.goroutines[id] && xOf(before.goroutines[id]) !== xOf(snap.goroutines[id]));
  const lead = walked ? 0.38 / speed : 0;
  const flight = 0.6 / speed;

  const uses = (g: Goroutine, t: Thing) =>
    (g.wait?.on.includes(t.name) ?? false) ||
    ((e.type === "meet" || e.type === "pass") && e.ch === t.name && (e.from === g.id || e.to === g.id)) ||
    ((e.type === "put" || e.type === "take" || e.type === "zero") && e.ch === t.name && e.g === g.id) ||
    (e.type === "lock" && e.mu === t.name && e.g === g.id) || (e.type === "wg.pass" && e.wg === t.name && e.g === g.id);

  const chips: Chip[] = [];
  /** On a crowded lane, what a goroutine prints takes the place of the value beside it. */
  const covered = (g: Goroutine) => e.type === "print" && e.g === g.id && handOf(g).y === Y[laneOf(g.name).row];
  for (const g of snap.goroutines) if (g.hand && g.status !== "done" && !covered(g)) {
    const mine = e.type === "read" || e.type === "take" ? e.g === g.id : e.type === "pass" && e.to === g.id;
    const source = !mine ? undefined : e.type === "read" ? spotOf(e.mem) : e.type === "take" ? spotOf(e.ch) : undefined;
    const gate = mine && e.type === "pass" ? spotOf(e.ch) : undefined;
    chips.push({
      id: `${g.hand.id}`, text: g.hand.value, by: g.hand.by, ...handOf(g), route: source ? [source] : gate && e.type === "pass" ? [handOf(snap.goroutines[e.from]), gate] : undefined,
      nudge: g.wait?.kind === "send" ? inward(laneOf(g.name), xOf(g) / W) : undefined,
    });
  }
  for (const t of scene.things) {
    const x = t.x * W;
    snap.channels[t.name]?.buffer.forEach((token, i) => {
      if (token.by < 0) return;
      const cap = caps[t.name];
      const slot = (i - (cap - 1) / 2) * pitch(cap);
      chips.push({ id: `${token.id}`, text: token.value, by: token.by, x, y: cy(t) + (t.flow === "down" ? -slot : slot), h: Math.min(30, pitch(cap) - 4), route: e.type === "put" && e.token.id === token.id ? [handOf(snap.goroutines[e.g])] : undefined });
    });
    if (e.type === "write" && e.mem === t.name) chips.push({ id: `${e.token.id}`, text: e.token.value, by: e.g, x, y: cy(t), route: [handOf(snap.goroutines[e.g])] });
    const more = e.type === "wg.done" && e.wg === t.name ? "−1" : (e.type === "wg.add" && e.wg === t.name) || (e.type === "spawn" && t.kind === "wg" && snap.waitGroups[t.name]?.count > (run.snapshots[snap.index - 1].waitGroups[t.name]?.count ?? 0)) ? "+1" : "";
    if (more && "g" in e) chips.push({ id: `count${snap.index}`, text: more, by: e.g, x, y: cy(t) - 30, route: [handOf(snap.goroutines[e.g])], h: 24 });
  }
  const flying = before ? chips.find((c) => c.route) : undefined;

  /** Closing a channel, unlocking or finishing the last task wakes whoever was waiting there. */
  const woken = e.type === "close" || e.type === "cancel" || e.type === "wg.done" ? e.woke : e.type === "unlock" && e.woke !== null ? [e.woke] : [];
  const origin = e.type === "close" || e.type === "cancel" ? spotOf(e.ch) : e.type === "wg.done" ? spotOf(e.wg) : e.type === "unlock" ? spotOf(e.mu) : undefined;

  return (
    <>
      <defs>{scene.lanes.map((l) => <g key={l.color} style={hue(l.color)}><Hatch id={`${hatch}${l.color}`} /></g>)}</defs>

      {/* The floors: every goroutine has a room of its own. */}
      {Y.slice(1).map((_, row) => <rect key={row} className="slab" y={ceiling(row) - SLAB / 2} width={W} height={SLAB} />)}
      {session.timed && <Clock now={snap.now} speed={speed} still={!before} />}

      <g fill="none" stroke="var(--color-line)" strokeWidth="4" strokeLinecap="round">
        {scene.lanes.map((l) => <motion.path key={l.goroutine} d={track(l)} initial={false} animate={{ opacity: born(l) ? 1 : 0 }} transition={fade} />)}
        {/* Dots mark a lane with nobody on it. */}
        {scene.lanes.filter((l) => l.from).map((l) => <motion.path key={l.goroutine} d={`M${start(l) + BEND} ${Y[l.row]}H${end(l)}`} strokeDasharray="1 11" initial={false} animate={{ opacity: born(l) ? 0 : 1 }} transition={fade} />)}
        {scene.empty && !deadlocked && <path d={`M${0.2 * W} ${Y[1]}H${0.72 * W}`} strokeDasharray="1 11" />}
      </g>

      {/* A tick for every step a lane goes through. */}
      <g stroke="var(--color-rule)" strokeWidth="2">
        {scene.lanes.map((l) => <motion.path key={l.goroutine} d={[...new Set(l.stations.map((s) => s.x))].map((x) => `M${x * W} ${Y[l.row] - 7}v14`).join("")} initial={false} animate={{ opacity: born(l) ? 1 : 0 }} transition={fade} />)}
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

      {/* An empty hand: this goroutine wants a value, and it will land here. */}
      {snap.goroutines.map((g) => (g.wait?.kind === "recv" || g.wait?.kind === "nil-recv") && !deadlocked && (
        <motion.rect key={`${g.id}/${g.at}`} className="wanted" style={hue(laneOf(g.name).color)} x={handOf(g).x - 14} y={handOf(g).y - 14} width="28" height="28" rx={R} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...fade, delay: lead }} />
      ))}

      {scene.lanes.map((l) => {
        const g = born(l);
        const w = pillWidth(l.goroutine);
        return (
          <g key={l.goroutine} style={hue(l.color)}>
            <motion.g className="pill" data-status={g?.status ?? "ready"} data-acting={(g && acting.has(g.id)) || undefined} initial={false}
              animate={{ x: g ? xOf(g) : start(l), y: g || !l.from ? Y[l.row] : Y[parentRow(l)], opacity: g ? 1 : 0 }} transition={travel}>
              <rect className="ring" x={-w / 2 - 5} y={-PILL / 2 - 5} width={w + 10} height={PILL + 10} rx={R + 4} />
              <PillFace name={l.goroutine} color={l.color} hatch={`${hatch}${l.color}`} />
            </motion.g>
          </g>
        );
      })}

      {/* Values are drawn over the goroutines, so you never lose sight of one on its way. */}
      {/* The tail behind a value in flight. */}
      {flying && <Streak key={`tail${snap.index}`} points={[...flying.route!, flying]} color={flying.by < 0 ? undefined : laneOf(last.goroutines[flying.by].name).color} width={14} delay={lead} time={flight} />}

      <AnimatePresence initial={false}>
        {chips.map(({ id, text, by, x, y, route, nudge, h = 30 }) => {
          const color = by < 0 ? undefined : laneOf(last.goroutines[by].name).color;
          const s = String(text);
          const w = chipWidth(text, h);
          const path = before && route;
          // It walks along with its goroutine first, slows down at the channel, and then goes on.
          const stops = path ? [null, path[0], ...path.slice(1).flatMap((p) => [p, p]), { x, y }] : [];
          const total = lead + flight;
          const times = path ? [0, lead / total, ...(path.length > 1 ? [(lead + flight * 0.42) / total, (lead + flight * 0.55) / total] : []), 1] : [];
          const move: Transition = path ? { duration: total, times, ease: path.length > 1 ? [WALK, "easeIn", "linear", "easeOut"] : [WALK, "easeInOut"] } : { ...travel, delay: flying && !path && !route ? lead : 0 };
          return (
            <motion.g key={id} style={color === undefined ? INK : hue(color)} initial={{ x: path?.[0].x ?? x, y: path?.[0].y ?? y, opacity: 0 }}
              animate={path ? { x: stops.map((p) => p && p.x), y: stops.map((p) => p && p.y), opacity: 1 } : { x, y, opacity: 1 }} exit={{ opacity: 0 }}
              transition={reduce ? { duration: 0 } : { ...move, opacity: { duration: 0.15 / speed, delay: lead } }}>
              <g className={nudge && !deadlocked ? "nudge" : undefined} style={{ "--d": `${(nudge ?? 0) * 5}px` } as React.CSSProperties}>
                <motion.rect initial={false} animate={{ x: -w / 2, y: -h / 2, width: w, height: h }} transition={travel} rx={color === undefined ? h / 2 : R} fill="var(--c)" />
                {/* The two bands of a capsule. */}
                <path className="bands" d={`M${4 - w / 2} ${4 - h / 2}v${h - 8}M${w / 2 - 4} ${4 - h / 2}v${h - 8}`} />
                <text className="mono" textAnchor="middle" y={h < 26 ? 4.5 : 5} style={{ fill: "var(--color-on)", fontWeight: 600, fontSize: h < 26 ? 12.5 : undefined }}>{s}</text>
              </g>
            </motion.g>
          );
        })}
      </AnimatePresence>

      {/* The news reaches everyone who was waiting for it. */}
      {before && origin && woken.map((id) => <Streak key={`wake${snap.index}/${id}`} points={[origin, pillOf(id)]} color={"g" in e && e.type !== "close" && e.type !== "cancel" ? laneOf(last.goroutines[e.g].name).color : undefined} width={6} delay={lead + (e.type === "wg.done" ? flight : 0.1)} time={0.45 / speed} />)}

      {deadlocked && session.cycle && loop()}

      <AnimatePresence initial={false}>{e.type === "print" && printed(e.g, e.text)}</AnimatePresence>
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
                initial={false} animate={{ scaleY: on ? 1 : 0, opacity: on ? 1 : 0 }} transition={reduce ? travel : { duration: 0.3 / speed, delay: on ? lead * 0.8 : 0, ease: [0.2, 0.7, 0.2, 1] }} />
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
    const mouth = t.flow === "down" ? -1 : 1;
    /** Without room beside the tube, its name goes above it, and the stopper has no handle there. */
    const above = !spot.side && t.kind === "chan" && !t.role;
    const plate = wide + 19 + Math.max(title().length * 9.6, spot.short ? 0 : text.length * 7.3);
    return (
      <motion.g initial={false} animate={{ opacity: visible ? 1 : 0 }} transition={fade} className={joined ? "joined" : undefined} style={holder !== null ? hue(laneOf(last.goroutines[holder].name).color) : undefined}>
        {/* A sign on the ceiling, so the name doesn't lie on the floor above. */}
        {!!spot.side && <rect className="plate" x={spot.side > 0 ? x : x - plate} y={y - (spot.short ? 14 : 21)} width={plate} height={spot.short ? 28 : 42} rx={R} />}
        {t.kind === "chan" && (
          <>
            <rect className="gate" data-state={ch?.state} x={x - wide} y={y - half} width={wide * 2} height={half * 2} rx={R} />
            {/* One place for each value the buffer can hold. */}
            {caps[t.name] > 1 && <path d={Array.from({ length: caps[t.name] - 1 }, (_, i) => `M${x - wide + 2} ${y + (i + 1 - caps[t.name] / 2) * pitch(caps[t.name])}h${wide * 2 - 4}`).join("")} stroke="var(--color-chan)" strokeWidth="1.5" opacity="0.45" />}
            {[-1, 1].map((end) => <rect key={end} className="collar" x={x - wide - 3} y={y + end * half - 3} width={wide * 2 + 6} height="6" rx="3" />)}
            {/* The stopper goes in the end where values come in. */}
            {ch?.state === "closed" && <path className="shut" d={`M${x - wide + 4} ${y + mouth * (half + 5)}h${wide * 2 - 8}${above && mouth < 0 ? "" : `M${x - 7} ${y + mouth * (half + 11)}h14`}`} />}
          </>
        )}
        {t.kind === "mutex" && (
          <g className="box" data-held={holder !== null || undefined}>
            <rect x={x - 20} y={y - 20} width="40" height="40" rx={R} />
            <path className="shackle" d={`M${x - 5} ${y - 2}v-4a5 5 0 0 1 10 0v4`} />
            <path className="solid" d={`M${x - 8} ${y - 2}h16v10h-16z`} />
          </g>
        )}
        {(t.kind === "wg" || t.kind === "mem") && (
          <g className="box" data-bad={racing || undefined}>
            <rect x={x - wide} y={y - half} width={wide * 2} height={half * 2} rx={R} />
            {/* A ledger has a spine, and a sign-out board has a clip. */}
            {t.kind === "mem" ? <path className="spine" d={`M${x - wide + 8} ${y - half + 1}v${half * 2 - 2}`} /> : <rect className="clip" x={x - 10} y={y - half - 4} width="20" height="8" rx="3" />}
            <Roll x={x} y={y + 6} value={String(t.kind === "wg" ? (snap.waitGroups[t.name]?.count ?? 0) : snap.memory[t.name]?.value)} delay={before ? lead + flight * 0.8 : 0} speed={speed} still={!before} />
          </g>
        )}
        <text x={x + spot.side * (wide + 11)} y={!spot.side ? (above ? y - half - 10 : y + half + 15) : spot.short ? y + 5 : y - 2} textAnchor={!spot.side ? "middle" : spot.side < 0 ? "end" : "start"} className="mono" stroke={spot.side ? undefined : "var(--color-stage)"} strokeWidth="5" strokeLinejoin="round" style={{ paintOrder: "stroke", fill: t.kind === "chan" ? "var(--color-chan)" : "var(--color-ink)", fontWeight: 600, fontSize: !spot.side ? 12.5 : tight ? 15 : 16 }}>{title()}</text>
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
      if (e.type === "write" && e.mem === t.name && e.old === e.token.value) return { text: `${e.old} → ${e.token.value}, lost`, bad: true };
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
          <motion.text key={wait} className="own" textAnchor="middle" x={Math.max(w / 2 + (session.timed && !l.row ? 96 : 8), Math.min(W - w / 2 - 8, x))} y={l.row ? Y[l.row] + 64 : Y[0] - 56}
            style={bad ? { fill: "var(--color-fault)" } : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={reduce ? fade : { ...fade, delay: lead + 0.12 / speed }}>{wait}</motion.text>
        )}
      </g>
    );
  }

  /** What a goroutine prints, in a speech bubble on its own lane, where no label ever is. */
  function printed(id: number, text: string) {
    const { x, y } = pillOf(id);
    const l = laneOf(last.goroutines[id].name);
    const gap = pillWidth(l.goroutine) / 2 + 13;
    const right = W - 4 - (x + gap);
    const left = x - gap - 4;
    const side = right >= text.length * 8.5 + 22 || right >= left ? 1 : -1;
    const fits = Math.max(3, Math.floor(((side > 0 ? right : left) - 22) / 8.5));
    const shown = text.length > fits ? `${text.slice(0, fits - 1)}…` : text;
    const w = shown.length * 8.5 + 20;
    const edge = x + side * gap;
    return (
      <motion.g key={`print${snap.index}`} className="bubble" style={{ ...hue(l.color), originX: side > 0 ? 0 : 1, originY: 0.5 }} initial={{ opacity: 0, scale: reduce ? 1 : 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
        transition={reduce ? { duration: 0 } : { type: "spring", duration: 0.45 / speed, bounce: 0.15, delay: before ? lead : 0, opacity: { duration: 0.12 / speed, delay: before ? lead : 0 } }}>
        <path d={side > 0 ? `M${edge - 7} ${y}l8 -6v-5a4 4 0 0 1 4 -4h${w - 8}a4 4 0 0 1 4 4v22a4 4 0 0 1 -4 4h${8 - w}a4 4 0 0 1 -4 -4v-5z` : `M${edge + 7} ${y}l-8 -6v-5a4 4 0 0 0 -4 -4h${8 - w}a4 4 0 0 0 -4 4v22a4 4 0 0 0 4 4h${w - 8}a4 4 0 0 0 4 -4v-5z`} />
        <text className="mono" textAnchor="middle" x={edge + side * (1 + w / 2)} y={y + 5}>{shown}</text>
      </motion.g>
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

/** A short tail that runs along a path once and is gone. */
function Streak({ points, color, width, delay, time }: { points: Point[]; color?: number; width: number; delay: number; time: number }) {
  return (
    <motion.path className="streak" style={color === undefined ? undefined : hue(color)} d={points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join("")} fill="none" strokeWidth={width} strokeLinecap="round"
      initial={{ pathLength: 0, pathOffset: 0, opacity: 0 }} animate={{ pathLength: [0, 0.4, 0.4, 0], pathOffset: [0, 0.05, 0.5, 1], opacity: [0, 0.45, 0.45, 0] }} transition={{ delay, duration: time * 1.1, times: [0, 0.25, 0.65, 1], ease: "linear" }} />
  );
}

/** A number that rolls over when it changes. The old one stays until the change has landed. */
function Roll({ x, y, value, delay, speed, still }: { x: number; y: number; value: string; delay: number; speed: number; still: boolean }) {
  const [landed, setLanded] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setLanded(value), still ? 0 : delay * 1000);
    return () => clearTimeout(timer);
  }, [value, delay, still]);
  const shown = still ? value : landed;
  return (
    <AnimatePresence initial={false}>
      <motion.text key={shown} className="mono" textAnchor="middle" x={x} y={y} style={{ fontSize: 17, fontWeight: 600, fill: "var(--color-ink)" }}
        initial={{ opacity: 0, translateY: still ? 0 : -14 }} animate={{ opacity: 1, translateY: 0 }} exit={{ opacity: 0, translateY: still ? 0 : 14 }} transition={{ duration: still ? 0 : 0.25 / speed }}>{shown}</motion.text>
    </AnimatePresence>
  );
}

/** Simulated time. It runs forward to the next moment something happens. */
function Clock({ now, speed, still }: { now: number; speed: number; still: boolean }) {
  const ms = useMotionValue(now);
  const text = useTransform(ms, (v) => `${Math.round(v)} ms`);
  const turn = useTransform(ms, (v) => v * 7.2);
  useEffect(() => {
    if (still) { ms.set(now); return; }
    const run = animate(ms, now, { duration: 0.7 / speed, ease: "easeInOut" });
    return () => run.stop();
  }, [now, speed, still, ms]);
  return (
    <g className="clock">
      <circle cx="24" cy="19" r="8" />
      <motion.path d="M24 19V13.5" style={{ rotate: turn, transformBox: "view-box", transformOrigin: "24px 19px" }} />
      <motion.text x="39" y="24" style={{ fontWeight: 600 }}>{text}</motion.text>
    </g>
  );
}
