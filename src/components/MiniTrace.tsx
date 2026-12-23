import { defaults, loadSession } from "@/player/session";
import { Hatch, hue } from "@/player/shapes";
import { links } from "@/player/signals";
import { scenarios, type ScenarioId } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";

const W = 440;
const H = 46;

/** The recording of a simulation, small enough for a list. It is the real run, drawn without names or numbers. */
export function MiniTrace({ id }: { id: ScenarioId }) {
  const scenario: Scenario = scenarios[id];
  const { run, scene } = loadSession(scenario, defaults(scenario));
  const { snapshots } = run;
  const last = snapshots.at(-1)!;
  const row = H / scene.lanes.length;
  const bar = Math.min(10, row - 3);
  const y = (r: number) => (r + 0.5) * row;
  const x = (i: number) => (i * (W - 3)) / snapshots.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-[560px]" aria-hidden="true">
      <defs>{scene.lanes.map((l) => <g key={l.color} style={hue(l.color)}><Hatch id={`mini-${id}-${l.color}`} /></g>)}</defs>
      {scene.lanes.map((lane) => {
        const g = last.goroutines.findIndex((g) => g.name === lane.goroutine);
        const states = snapshots.map((s) => s.goroutines[g]?.status);
        const born = states.findIndex(Boolean);
        const end = states.findIndex((s) => s === "done" || s === "stopped" || s === "panicked");
        const until = x(end < 0 ? states.length : end);
        const waits = spans(states.map((s) => s === "blocked"));
        const stuck = last.outcome?.kind === "deadlock" && states.at(-1) === "blocked";
        return (
          <g key={lane.goroutine} style={hue(lane.color)}>
            {lane.from && <path d={`M${x(born) + 0.75} ${y(scene.lanes.find((l) => l.goroutine === lane.from!.goroutine)!.row)}V${y(lane.row)}`} stroke="var(--c)" strokeWidth="1.5" />}
            {spans(states.map((s) => s === "ready")).map(([a, b]) => <rect key={a} x={x(a)} y={y(lane.row) - bar / 2} width={x(b) - x(a)} height={bar} fill="var(--c)" />)}
            {waits.map(([a, b]) => (
              <g key={a}>
                <rect x={x(a)} y={y(lane.row) - bar / 2} width={x(b) - x(a)} height={bar} fill={`url(#mini-${id}-${lane.color})`} />
                <path d={`M${x(a)} ${y(lane.row) - bar / 2 + 0.5}H${x(b)}M${x(a)} ${y(lane.row) + bar / 2 - 0.5}H${x(b)}`} stroke="var(--c)" />
              </g>
            ))}
            <path d={`M${until + 1} ${y(lane.row) - bar / 2 - 1.5}v${bar + 3}`} stroke={stuck || states.at(-1) === "panicked" ? "var(--color-fault)" : "var(--c)"} strokeWidth="2.5" />
          </g>
        );
      })}
      {links({ run, scene }).map((l) => (
        <g key={`${l.from}-${l.to}`} stroke="var(--color-chan)" strokeWidth="2">
          <path d={`M${x(l.from + 0.5)} ${y(l.rows[0])}L${x(l.to + 0.5)} ${y(l.rows[1])}`} />
        </g>
      ))}
    </svg>
  );
}

/** Where a list is true: the first position of every stretch, and the one after it. */
function spans(on: boolean[]) {
  const out: [number, number][] = [];
  on.forEach((is, i) => { if (!is) return; const last = out.at(-1); if (last?.[1] === i) last[1]++; else out.push([i, i + 1]); });
  return out;
}
