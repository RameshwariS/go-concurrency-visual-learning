import type { Snapshot } from "@/sim";
import { Rich } from "./Rich";
import type { Session } from "./session";
import { hue, SHAPES } from "./shapes";

/** What a step is about: who does it and on which line, what happens, and the rule behind it. */
export function Caption({ session, snap }: { session: Session; snap: Snapshot }) {
  const e = snap.event;
  const actor = "g" in e ? snap.goroutines[e.g] : undefined;
  const label = actor && (actor.at ?? actor.next);
  const line = label ? session.source.lines[session.source.at[label] - 1].replace(/\s*\/\/.*$/, "").trim() : "";
  const color = actor && session.scene.lanes.find((l) => l.goroutine === actor.name)!.color;
  return (
    <div>
      <p className="flex h-6 items-center gap-2.5 text-[15px]" style={color === undefined ? undefined : hue(color)}>
        {actor && color !== undefined ? (
          <>
            <svg viewBox="-7 -7 14 14" className="size-3 flex-none" aria-hidden="true"><path d={SHAPES[color]} fill="var(--c)" /></svg>
            <span className="font-semibold text-(--c)">{actor.name}</span>
            <code className="truncate text-mute">{line}</code>
          </>
        ) : <span className="font-semibold text-mute">{e.type === "tick" ? "Time passes" : "The whole program"}</span>}
      </p>
      <Words say={session.says[snap.index]} why={session.whys[snap.index]} />
    </div>
  );
}

function Words({ say, why }: { say: string; why: string }) {
  return (
    <>
      <p className="mt-1 max-w-[38em] font-display text-[clamp(19px,1.95cqi,22px)] leading-[1.32] font-medium text-pretty"><Rich>{say}</Rich></p>
      {why && <p className="mt-2 max-w-[62ch] border-l-3 border-line pl-3 text-[16px] leading-[1.45] text-mute text-pretty"><Rich>{why}</Rich></p>}
    </>
  );
}

/** Keeps room for the longest captions of a player, so its height never changes between steps. */
export function CaptionRoom({ texts }: { texts: { say: string; why: string }[] }) {
  return texts.map((t) => (
    <div key={t.say + t.why} className="invisible" aria-hidden="true"><div className="h-6" /><Words {...t} /></div>
  ));
}
