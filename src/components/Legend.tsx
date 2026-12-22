import { hue, SHAPES } from "@/player/shapes";

const Pill = ({ name, color, x, y = 22, status = "ready" }: { name: string; color: number; x: number; y?: number; status?: string }) => {
  const w = 50 + name.length * 8;
  return (
    <g className="pill" data-status={status} data-frozen style={hue(color)} transform={`translate(${x} ${y})`}>
      <rect className="body" x={-w / 2} y="-18" width={w} height="36" rx="18" />
      <path className="mark" d={SHAPES[color]} transform={`translate(${17 - w / 2})`} />
      <text x={30 - w / 2} y="5">{name}</text>
    </g>
  );
};
const Lane = ({ color, to }: { color: number; to: number }) => (
  <g strokeWidth="4" strokeLinecap="round" style={hue(color)}><path d="M4 22H156" stroke="var(--color-line)" /><path d={`M4 22H${to}`} stroke="var(--c)" /></g>
);
const Value = ({ text, x, y }: { text: string; x: number; y: number }) => (
  <g style={hue(1)}><rect x={x - 14} y={y - 14} width="28" height="28" rx="5" fill="var(--c)" /><text className="mono" textAnchor="middle" x={x} y={y + 5} style={{ fill: "var(--color-on)", fontWeight: 600 }}>{text}</text></g>
);

const items: { art: React.ReactNode; text: string }[] = [
  { art: <><Lane color={0} to={90} /><Pill name="main" color={0} x={96} /></>, text: "A goroutine on its lane. The filled shape means that it can run. The words along a lane are the steps it will go through." },
  { art: <><Lane color={1} to={80} /><Pill name="worker" color={1} x={86} status="blocked" /></>, text: "A dashed outline means that it’s waiting. It can’t go on until something else happens." },
  { art: <><Lane color={1} to={100} /><Pill name="worker" color={1} x={104} status="done" /></>, text: "Faded means that it’s finished. The names are ours, by the way. Goroutines don’t have names in Go." },
  { art: <><rect className="gate" x="14" y="15" width="50" height="14" rx="6" /><rect className="gate" x="96" y="4" width="50" height="36" rx="8" /><Value text="7" x={121} y={22} /></>, text: "Channels are always this color. A thin one can’t store anything. A tall one has a buffer, here with the value 7 in it." },
  {
   text: "Things that goroutines share: a lock, a counter for a WaitGroup, and a variable.",
    art: (
      <>
        <g className="box" data-held style={hue(1)}><rect x="2" y="2" width="40" height="40" rx="10" /><path d="M17 20v-4a5 5 0 0 1 10 0v4" /><path className="solid" d="M14 20h16v10h-16z" /></g>
        <g className="box"><rect x="54" y="5" width="46" height="34" rx="17" /><rect x="112" y="5" width="46" height="34" rx="6" /></g>
        {[["2", 77], ["0", 135]].map(([t, x]) => <text key={t} className="mono" textAnchor="middle" x={x} y="28" style={{ fontSize: 17, fontWeight: 600, fill: "var(--color-ink)" }}>{t}</text>)}
      </>
    ),
  },
  {
   text: "The timeline below the picture. Solid is time when a goroutine could run, and striped is time spent waiting. Drag the marker to go to any moment.",
    art: (
      <g style={hue(1)}>
        <defs><pattern id="legend-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.5" height="7" fill="var(--color-mute)" /></pattern></defs>
        <rect x="4" y="18" width="70" height="14" fill="var(--c)" /><rect x="74" y="18" width="82" height="14" fill="url(#legend-hatch)" /><path d="M74 18h82M74 32h82" stroke="var(--c)" strokeWidth="2" />
        <path d="M110 8V42" stroke="var(--color-ink)" strokeWidth="2" /><path d="M103 2h14v7l-7 7l-7-7z" fill="var(--color-ink)" />
      </g>
    ),
  },
];

/** The key to the drawing. It uses the same shapes and styles as the stage. */
export function Legend({ open }: { open?: boolean }) {
  return (
    <details open={open} className="group pb-[clamp(26px,3vw,44px)]">
      <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 font-display text-[21px] font-semibold hover:text-chan">
        <svg viewBox="0 0 12 12" className="size-3 flex-none fill-current transition-transform group-open:rotate-90" aria-hidden="true"><path d="M3 1l7 5l-7 5z" /></svg>
        How to read the picture
      </summary>
      <ul className="mt-3 grid gap-x-10 gap-y-7 border-y border-line py-6 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li key={item.text}>
            <svg viewBox="0 0 160 44" width="160" height="44" className="stage-svg overflow-visible" aria-hidden="true">{item.art}</svg>
            <p className="mt-2.5 max-w-[44ch] text-[16px] leading-[1.5] text-pretty">{item.text}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}
