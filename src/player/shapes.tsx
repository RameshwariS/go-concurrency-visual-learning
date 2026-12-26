/** One shape per goroutine, so color is never the only way to tell them apart. Drawn in a 12-unit box around 0,0. */
export const SHAPES = [
  "M-6 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0",
  "M-5.5-5.5h11v11h-11z",
  "M0-6.5L6.5 5.5h-13z",
  "M0-7L7 0L0 7L-7 0z",
  "M-2.2-6.5h4.4v4.3h4.3v4.4h-4.3v4.3h-4.4v-4.3h-4.3v-4.4h4.3z",
  "M-3.4-6h6.8L7 0L3.4 6h-6.8L-7 0z",
];
export const hue = (color: number) => ({ "--c": `var(--color-g${color + 1})` }) as React.CSSProperties;

/** The stripes that mean "waiting", in the color around them. They look the same on a lane, in the code and on the timeline. */
export const Hatch = ({ id }: { id: string }) => (
  <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="7" fill="var(--c)" /></pattern>
);

/** Every goroutine on the stage is this tall, and wide enough for its name. A bold 15px character takes 8px. */
export const PILL = 34;
export const pillWidth = (name: string) => 50 + name.length * 8;

/** A goroutine, drawn around 0,0. The group around it says with `data-status` whether it can run. */
export function PillFace({ name, color, hatch }: { name: string; color: number; /** Id of the stripes in this color. */ hatch: string }) {
  const w = pillWidth(name);
  const box = { x: -w / 2, y: -PILL / 2, width: w, height: PILL, rx: 8 };
  return (
    <>
      <rect className="body" {...box} />
      <rect className="wait" {...box} fill={`url(#${hatch})`} />
      <path className="mark" d={SHAPES[color]} transform={`translate(${17 - w / 2})`} />
      <text x={30 - w / 2} y="5">{name}</text>
    </>
  );
}

/** The small mark in front of a goroutine's name. */
export const Mark = ({ of, className = "size-3", fill = "var(--c)" }: { of: number; className?: string; fill?: string }) => (
  <svg viewBox="-7 -7 14 14" className={`${className} flex-none`} aria-hidden="true"><path d={SHAPES[of]} fill={fill} /></svg>
);
