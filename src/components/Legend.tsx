import { Hatch, hue, PillFace } from "@/player/shapes";

const Pill = ({ name, color, x, y = 22, status = "ready" }: { name: string; color: number; x: number; y?: number; status?: string }) => (
  <g className="pill" data-status={status} style={hue(color)} transform={`translate(${x} ${y})`}><PillFace name={name} color={color} hatch={`legend${color}`} /></g>
);
const Lane = ({ color, to }: { color: number; to: number }) => (
  <g strokeWidth="4" strokeLinecap="round" style={hue(color)}><path d="M4 22H156" stroke="var(--color-line)" /><path d="M20 15v14M145 15v14" stroke="var(--color-rule)" strokeWidth="2" strokeLinecap="butt" /><path d={`M4 22H${to}`} stroke="var(--c)" /></g>
);
const Value = ({ text, x, y }: { text: string; x: number; y: number }) => (
  <g style={hue(1)}><rect x={x - 14} y={y - 13} width="28" height="26" rx="8" fill="var(--c)" /><text className="mono" textAnchor="middle" x={x} y={y + 5} style={{ fill: "var(--color-on)", fontWeight: 600 }}>{text}</text></g>
);

const items: { art: React.ReactNode; text: string }[] = [
  { art: <><Lane color={0} to={90} /><Pill name="main" color={0} x={96} /></>, text: "A goroutine on its floor. A solid block means that it can run. The marks along the lane are the steps it will go through." },
  { art: <><Lane color={1} to={80} /><Pill name="worker" color={1} x={86} status="blocked" /></>, text: "Stripes mean that it’s waiting. It can’t go on until something else happens." },
  { art: <><Lane color={1} to={100} /><Pill name="worker" color={1} x={104} status="done" /></>, text: "An empty outline means that it’s finished. The names are ours, by the way. Goroutines don’t have names in Go." },
  { art: <><rect className="gate" x="14" y="16" width="50" height="12" rx="6" /><path className="collar" d="M12 13h54a3 3 0 0 1 0 6H12a3 3 0 0 1 0-6zM12 25h54a3 3 0 0 1 0 6H12a3 3 0 0 1 0-6z" /><rect className="gate" x="96" y="4" width="50" height="36" rx="8" /><path className="collar" d="M94 1h54a3 3 0 0 1 0 6H94a3 3 0 0 1 0-6zM94 37h54a3 3 0 0 1 0 6H94a3 3 0 0 1 0-6z" /><Value text="7" x={121} y={22} /></>, text: "A channel is a brass tube through the floor. A thin one can’t store anything. A tall one has a buffer, here with the value 7 in it." },
  {
    text: "Things that goroutines share: a lock, a counter for a WaitGroup, and a variable.",
    art: (
      <>
        <g className="box" data-held style={hue(1)}><rect x="2" y="2" width="40" height="40" rx="8" /><path d="M17 20v-4a5 5 0 0 1 10 0v4" /><path className="solid" d="M14 20h16v10h-16z" /></g>
        <g className="box"><rect x="54" y="5" width="46" height="34" rx="8" /><rect className="clip" x="67" y="1" width="20" height="8" rx="3" /><rect x="112" y="5" width="46" height="34" rx="8" /><path className="spine" d="M120 6v32" /></g>
        {[["2", 77], ["0", 135]].map(([t, x]) => <text key={t} className="mono" textAnchor="middle" x={x} y="28" style={{ fontSize: 17, fontWeight: 600, fill: "var(--color-ink)" }}>{t}</text>)}
      </>
    ),
  },
  {
    text: "The recording below the picture. Each goroutine has a row: solid while it could run, striped while it waited. The rows under them show what the goroutines share. Drag the marker to go to any moment.",
    art: (
      <>
        <g style={hue(1)}><rect x="4" y="9" width="70" height="12" fill="var(--c)" /><rect x="74" y="9" width="82" height="12" fill="url(#legend1)" /><path d="M74 9h82M74 21h82" stroke="var(--c)" strokeWidth="1.5" /></g>
        <path className="signal-rest" d="M4 40H40" />
        <g style={{ "--c": "var(--color-chan)" } as React.CSSProperties}><rect className="signal-box" x="40" y="26" width="116" height="16" rx="2" /><rect className="signal-fill" x="41" y="34" width="114" height="7" /></g>
        <path d="M110 6V44" stroke="var(--color-ink)" strokeWidth="2" /><path d="M104 0h12v5l-6 6l-6-6z" fill="var(--color-ink)" />
      </>
    ),
  },
];

/** The key to the drawing. It uses the same shapes and styles as the stage. */
export function Legend({ open }: { open?: boolean }) {
  return (
    <details open={open} className="group my-3 rounded-ui border border-line">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2.5 px-5 font-bold hover:bg-stage">
        <svg viewBox="0 0 12 12" className="size-2.5 flex-none fill-current group-open:rotate-90" aria-hidden="true"><path d="M3 1l7 5l-7 5z" /></svg>
        How to read the picture
      </summary>
      <svg width="0" height="0" className="absolute" aria-hidden="true"><defs>{[0, 1].map((c) => <g key={c} style={hue(c)}><Hatch id={`legend${c}`} /></g>)}</defs></svg>
      <ul className="grid gap-x-10 gap-y-6 border-t border-line px-5 py-5 @min-[600px]:grid-cols-2 @min-[960px]:grid-cols-3">
        {items.map((item) => (
          <li key={item.text}>
            <svg viewBox="0 0 160 44" width="160" height="44" className="stage-svg overflow-visible" aria-hidden="true">{item.art}</svg>
            <p className="mt-2 read-note text-note">{item.text}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}
