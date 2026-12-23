import { Gopher } from "@/components/Gopher";
import type { Snapshot } from "@/sim";
import { moodOf } from "./mood";
import { Rich } from "./Rich";
import type { Session } from "./session";
import { hue, Mark } from "./shapes";

/** What a step is about: who does it and on which line, what happens, and the rule behind it. */
export function Caption({ session, snap }: { session: Session; snap: Snapshot }) {
  const e = snap.event;
  const actor = "g" in e ? snap.goroutines[e.g] : undefined;
  const label = actor && (actor.at ?? actor.next);
  const line = label ? session.source.lines[session.source.at[label] - 1].replace(/\s*\/\/.*$/, "").trim() : "";
  const color = actor && session.scene.lanes.find((l) => l.goroutine === actor.name)!.color;
  return (
    <div>
      <p className="flex h-6 items-center gap-2 text-ui" style={color === undefined ? undefined : hue(color)}>
        {actor && color !== undefined ? (
          <>
            <Mark of={color} />
            <span className="font-bold text-(--c)">{actor.name}</span>
            <code className="truncate text-mute">{line}</code>
          </>
        ) : <><Gopher mood={moodOf(session.run, snap)} className="-mt-2 h-8" /><span className="font-semibold text-mute">{e.type === "tick" ? "Time passes" : "The whole program"}</span></>}
      </p>
      <Words say={session.says[snap.index]} why={session.whys[snap.index]} />
    </div>
  );
}

/** What happened, and below it the rule in the voice of an explanation. */
export function Words({ say, why }: { say: string; why: string }) {
  return (
    <>
      <p className="mt-1 max-w-[62ch] text-h3 font-semibold text-pretty"><Rich>{say}</Rich></p>
      {why && <p className="mt-2 read-note text-mute"><Rich>{why}</Rich></p>}
    </>
  );
}

/** Keeps room for the longest captions of a player, so its height never changes between steps. */
export function CaptionRoom({ texts }: { texts: { say: string; why: string }[] }) {
  return texts.map((t) => (
    <div key={t.say + t.why} className="invisible" aria-hidden="true"><div className="h-6" /><Words {...t} /></div>
  ));
}
