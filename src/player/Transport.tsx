import type { Ref } from "react";
import type { Snapshot } from "@/sim";
import { Choices } from "./Choices";
import type { Session } from "./session";
import { hue, SHAPES } from "./shapes";

/** Step back, play, step forward, where you are, and the speed. */
export function Transport({ name, playing, waiting, index, count, speed, onStep, onToggle, onSpeed, playRef }: {
  name: string; playing: boolean; /** True while something else has to be answered first. */ waiting: boolean; index: number; /** How many steps the run has. */ count: number; speed: number;
  onStep: (by: 1 | -1) => void; onToggle: () => void; onSpeed: (speed: number) => void; playRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="transport">
      <div className="flex gap-1">
        <IconButton label="Step back" disabled={index === 0} onClick={() => onStep(-1)} path="M4 4h2.5v12H4zM16 4v12L7.5 10z" />
        <button ref={playRef} type="button" aria-disabled={waiting} aria-label={playing ? "Pause" : "Play"} onClick={onToggle} className="btn btn-solid min-w-[104px] @max-[400px]:min-w-14 @max-[345px]:min-w-11 @max-[345px]:px-3">
          <Icon path={playing ? "M4 3h4v14H4zM12 3h4v14h-4z" : "M5 2.5v15L17.5 10z"} /><span className="@max-[400px]:hidden">{playing ? "Pause" : "Play"}</span>
        </button>
        <IconButton label="Step forward" disabled={waiting || index === count - 1} onClick={() => onStep(1)} path="M13.5 4H16v12h-2.5zM4 4v12l8.5-6z" />
      </div>
      <p className="text-meta text-mute tabular-nums @max-[480px]:sr-only">Step <b className="font-semibold text-ink">{index + 1}</b> of {count}</p>
      <div className="ml-auto">
        <Choices name={`${name}-speed`} legend="Speed" hideLegend value={String(speed)} onChange={(v) => onSpeed(Number(v))}
          options={[["0.5", "½×", "Half speed"], ["1", "1×", "Normal speed"], ["2", "2×", "Double speed"]].map(([value, label, aria]) => ({ value, label, aria }))} />
      </div>
    </div>
  );
}

const Icon = ({ path }: { path: string }) => <svg viewBox="0 0 20 20" className="size-4 flex-none fill-current" aria-hidden="true"><path d={path} /></svg>;

function IconButton({ label, path, ...rest }: { label: string; path: string } & React.ComponentProps<"button">) {
  return (
    <button type="button" aria-label={label} className="grid size-11 flex-none place-items-center rounded-ui hover:bg-stage disabled:cursor-default disabled:text-mute disabled:opacity-45 disabled:hover:bg-transparent" {...rest}>
      <svg viewBox="0 0 20 20" className="size-5 fill-current" aria-hidden="true"><path d={path} /></svg>
    </button>
  );
}

/** What the program has printed so far and who printed it, and how it failed if it did. */
export function Output({ session, snap }: { session: Session; snap: Snapshot }) {
  const prints = session.run.snapshots.slice(0, snap.index + 1).flatMap(({ event: e }) => (e.type === "print" ? [session.scene.lanes.find((l) => l.goroutine === snap.goroutines[e.g].name)!.color] : []));
  const failed = snap.outcome && "message" in snap.outcome ? snap.outcome : null;
  return (
    <div className="player-output mt-auto overflow-y-auto" tabIndex={0} role="region" aria-label="Output">
      <p className="text-meta text-mute">Output</p>
      <samp className="block text-meta font-medium [overflow-wrap:anywhere]">
        {snap.output.map((line, i) => (
          <span key={i} className="output-line -mx-1.5 flex items-baseline gap-2.5 px-1.5" style={hue(prints[i])} data-new={(snap.event.type === "print" && i === snap.output.length - 1) || undefined}>
            <svg viewBox="-7 -7 14 14" className="size-2.5 flex-none" aria-hidden="true"><path d={SHAPES[prints[i]]} fill="var(--c)" /></svg>
            <span className="min-w-0">{line || " "}</span>
          </span>
        ))}
        {failed && <span className="block text-fault">{failed.message}<br />{failed.trace}</span>}
        {!snap.output.length && !failed && <span className="text-mute">{snap.outcome ? "nothing" : "nothing yet"}</span>}
      </samp>
    </div>
  );
}
