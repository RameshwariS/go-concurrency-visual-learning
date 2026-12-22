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
