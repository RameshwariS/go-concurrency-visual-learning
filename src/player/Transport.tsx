import type { Ref } from "react";
import type { Snapshot } from "@/sim";
import { Choices } from "./Choices";
import type { Session } from "./session";
import { hue, SHAPES } from "./shapes";

/** Step back, play, step forward and speed. */
export function Transport({ name, playing, waiting, atStart, atEnd, speed, onStep, onToggle, onSpeed, playRef }: {
  name: string; playing: boolean; /** True while something else has to be answered first. */ waiting: boolean; atStart: boolean; atEnd: boolean; speed: number;
  onStep: (by: 1 | -1) => void; onToggle: () => void; onSpeed: (speed: number) => void; playRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="transport flex items-center gap-1.5 border-t border-r border-line px-5 py-3.5 [grid-area:ctl] @max-[900px]:border-r-0 @max-[900px]:px-4 @max-[345px]:gap-0 @max-[345px]:px-2.5">
      <IconButton label="Step back" disabled={atStart} onClick={() => onStep(-1)} path="M3 3h3v14H3zM17 3v14L7 10z" />
      <PlayButton ref={playRef} playing={playing} waiting={waiting} onClick={onToggle} className="mx-1 size-[54px] @max-[345px]:mx-0" />
      <IconButton label="Step forward" disabled={waiting || atEnd} onClick={() => onStep(1)} path="M14 3h3v14h-3zM3 3v14l10-7z" />
      <div className="ml-auto text-[14px]">
        <Choices name={`${name}-speed`} legend="Speed" hideLegend value={String(speed)} onChange={(v) => onSpeed(Number(v))}
          options={[["0.5", "½×", "Half speed"], ["1", "1×", "Normal speed"], ["2", "2×", "Double speed"]].map(([value, label, aria]) => ({ value, label, aria }))} />
      </div>
    </div>
  );
}

export function PlayButton({ playing, waiting, className = "", ...rest }: { playing: boolean; waiting?: boolean; ref?: Ref<HTMLButtonElement> } & React.ComponentProps<"button">) {
  return (
    <button type="button" aria-disabled={waiting} aria-label={playing ? "Pause" : "Play"} {...rest}
      className={`grid flex-none place-items-center rounded-full bg-go text-go-ink hover:brightness-110 aria-disabled:cursor-default aria-disabled:bg-line aria-disabled:text-mute aria-disabled:brightness-100 ${className}`}>
      <svg viewBox="0 0 20 20" className="size-5 fill-current" aria-hidden="true"><path d={playing ? "M4 3h4v14H4zM12 3h4v14h-4z" : "M5 2.5v15L17.5 10z"} /></svg>
    </button>
  );
}

function IconButton({ label, path, ...rest }: { label: string; path: string } & React.ComponentProps<"button">) {
  return (
    <button type="button" aria-label={label} className="grid size-[46px] flex-none place-items-center rounded-full hover:bg-stage disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent" {...rest}>
      <svg viewBox="0 0 20 20" className="size-5 fill-current" aria-hidden="true"><path d={path} /></svg>
    </button>
  );
}

/** What the program has printed so far and who printed it, and how it failed if it did. */
export function Output({ session, snap }: { session: Session; snap: Snapshot }) {
  const prints = session.run.snapshots.slice(0, snap.index + 1).flatMap(({ event: e }) => (e.type === "print" ? [session.scene.lanes.find((l) => l.goroutine === snap.goroutines[e.g].name)!.color] : []));
  const failed = snap.outcome && "message" in snap.outcome ? snap.outcome : null;
  return (
    <div className="player-output mt-auto overflow-y-auto border-t border-line px-5 @max-[900px]:px-4" tabIndex={0} role="region" aria-label="Output">
      <p className="text-[14px] text-mute">Output</p>
      <samp className="block text-[14px] leading-[1.5] font-medium [overflow-wrap:anywhere]">
        {snap.output.map((line, i) => (
          <span key={i} className="output-line flex items-baseline gap-2.5" style={hue(prints[i])} data-new={(snap.event.type === "print" && i === snap.output.length - 1) || undefined}>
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
