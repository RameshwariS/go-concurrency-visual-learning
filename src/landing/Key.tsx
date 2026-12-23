import { Gopher, type Mood } from "@/components/Gopher";
import { Hatch, hue, PILL, PillFace, pillWidth } from "@/player/shapes";

const signs: { mood: Mood; status: string; name: string; text: string }[] = [
  { mood: "calm", status: "ready", name: "Awake", text: "It can run." },
  { mood: "waiting", status: "blocked", name: "Asleep", text: "It’s waiting." },
  { mood: "happy", status: "done", name: "Finished", text: "Its work is over." },
];
const W = pillWidth("main") + 4;

/** From the gophers to the drawing: the three states of a goroutine, once as a gopher and once as it looks in every lesson. */
export function Key() {
  return (
    <ul className="grid grid-cols-3 gap-x-4 sm:gap-x-8" style={hue(0)}>
      {signs.map((s) => (
        <li key={s.name} className="grid content-start justify-items-start gap-2">
          <Gopher mood={s.mood} scarf className="h-18 max-sm:h-15" />
          <svg viewBox={`${-W / 2} ${-PILL / 2 - 2} ${W} ${PILL + 4}`} width={W} height={PILL + 4} className="stage-svg mt-1" aria-hidden="true">
            <defs><Hatch id={`key-${s.status}`} /></defs>
            <g className="pill" data-status={s.status}><PillFace name="main" color={0} hatch={`key-${s.status}`} /></g>
          </svg>
          <p className="text-note text-pretty"><b className="block">{s.name}</b><span className="text-mute">{s.text}</span></p>
        </li>
      ))}
    </ul>
  );
}
