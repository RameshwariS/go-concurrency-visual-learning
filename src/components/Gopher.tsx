import { useId } from "react";
import { Carrot } from "./Carrot";

/** How things stand. Go calls waiting goroutines "asleep", so `waiting` sleeps, in a cap with the stripes that mean the same on a lane. */
export type Mood = "calm" | "asking" | "happy" | "unsure" | "waiting" | "stuck";

const SIDES = [-1, 1];
/** Where the eyes look, from the middle. */
const LOOK: Partial<Record<Mood, [number, number]>> = { calm: [0, 1], asking: [2.5, -3], unsure: [-3.5, 2] };
const DOWN = "M13 82Q2 84 4 92Q8 99 19 94", UP = "M12 76Q0 68 5 60Q13 55 21 68";

/**
 * The gopher. It asks the questions, points out mistakes and shows how you are doing. Whatever it shows is always said
 * in words next to it, so screen readers skip it. Based on the Go gopher by Renée French (CC BY 4.0).
 */
export function Gopher({ mood = "calm", peek, carrot, hold = carrot, scarf, look = LOOK[mood] ?? [0, 0], className = "h-16" }: {
  mood?: Mood;
  /** Looks over the edge it stands on, and holds on with both paws. */
  peek?: boolean;
  /** A reward for something you finished. */
  carrot?: boolean;
  /** Keeps both paws in front, around whatever is drawn there. */
  hold?: boolean;
  /** Stands for a goroutine, and wears the color around it. */
  scarf?: boolean;
  look?: [number, number];
  /** At least the height. The width follows. */
  className?: string;
}) {
  const stripes = useId();
  const open = mood === "calm" || mood === "asking" || mood === "unsure";
  const front = hold || mood === "waiting";
  const body = (
    <g className="gopher-body">
      {SIDES.map((s) => <g key={s}><circle className="fur" cx={60 + s * 35} cy="34" r="12" /><circle className="pink" cx={60 + s * 36} cy="34" r="5.5" /></g>)}
      {!peek && SIDES.map((s) => <ellipse key={s} className="tan" cx={60 + s * 18} cy="110" rx="11" ry="5.8" />)}
      <path className="fur" d="M60 18C93 18 110 42 110 71C110 98 92 111 60 111C28 111 10 98 10 71C10 42 27 18 60 18Z" />
      <path className="belly" d="M60 85c19 0 30 8 30 17.5c-6 5-17 7.5-30 7.5s-24-2.5-30-7.5c0-9.5 11-17.5 30-17.5z" />
      {scarf && <g className="scarf"><path d="M78 96l5 15q6 .5 10-3.5l-5-15z" /><path d="M13.5 82Q60 103 106.5 82Q109 87.5 104.5 91.5Q60 111 15.5 91.5Q11 87.5 13.5 82Z" /></g>}
      {SIDES.map((s) => <ellipse key={s} className="pink" cx={60 + s * 37.5} cy="83" rx="7.5" ry="4.8" />)}

      {SIDES.map((s) => {
        const cx = 60 + s * 23.5;
        if (mood === "happy") return <path key={s} className="lash" d={`M${cx - 12} 65q12-17 24 0`} />;
        if (mood === "waiting") return <path key={s} className="lash" d={`M${cx - 12} 62q12 11 24 0`} />;
        return (
          <g key={s} className="eye">
            <circle className="white" cx={cx} cy="60" r="18" />
            {open ? (
              <g className="pupil" style={{ transform: `translate(${look[0]}px, ${look[1]}px)` }}>
                <circle className="dot" cx={cx} cy="60" r={mood === "unsure" ? 11.5 : 14} />
                <circle className="white" cx={cx - 4.5} cy="55" r={mood === "unsure" ? 3.8 : 5} /><circle className="white" cx={cx + 5} cy="65.5" r="2.3" />
              </g>
            ) : <path className="swirl" d={`M${cx} 60c3-3 7 1 4 5s-11 3-11-4 8-12 15-7 5 15-2 18`} />}
          </g>
        );
      })}
      {mood === "unsure" && SIDES.map((s) => <path key={s} className="lash" d={`M${60 + s * 31} 39l${-s * 13}-5`} />)}

      {mood === "happy" && <><path className="mouth" d="M45.5 79Q48 100 60 100Q72 100 74.5 79Z" /><path className="tongue" d="M52 95.5Q60 88 68 95.5Q60 101.5 52 95.5Z" /></>}
      {mood === "stuck" ? <path className="line" d="M50 88q3.3-5 6.6 0t6.6 0t6.6 0" /> : <path className="tooth" d="M55 80h10v5.5a2.5 2.5 0 0 1-2.5 2.5h-5a2.5 2.5 0 0 1-2.5-2.5zM60 81v6" />}
      <ellipse className="tan" cx="60" cy="77.5" rx="10.5" ry="6.5" />
      <ellipse className="dot" cx="60" cy="73.5" rx="5" ry="3.5" />

      {mood === "waiting" && (
        <g className="cap">
          <pattern id={stripes} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" className="white" /><rect width="4.5" height="9" className="cap-color" /></pattern>
          <path d="M24 42C32 16 54 3 78 7C99 11 110 28 111 47C104 39 99 39 95 43Z" fill={`url(#${stripes})`} />
          <path className="white" d="M22 40Q60 18 98 40Q102 43 100 47.5Q97 51 92 48.5Q60 31 28 48.5Q23 51 20 47.5Q18 43 22 40Z" />
          <circle className="white" cx="111" cy="52" r="7" />
        </g>
      )}
      {!peek && (front ? SIDES.map((s) => <ellipse key={s} className="fur" cx={60 + s * 13} cy="98" rx="7.5" ry="6.3" />)
        : SIDES.map((s) => <path key={s} className="fur" d={mood === "happy" ? UP : DOWN} transform={s > 0 ? "matrix(-1 0 0 1 120 0)" : undefined} />))}
      {carrot && <g transform="translate(38 74) scale(0.9)"><Carrot /></g>}
    </g>
  );
  return (
    <svg viewBox={peek ? "0 10 120 88" : "0 0 120 120"} className={`gopher flex-none ${className}`} data-mood={mood} data-peek={peek || undefined} aria-hidden="true">
      {peek ? <><svg x="-20" y="-30" width="160" height="128" viewBox="-20 -30 160 128">{body}</svg>{SIDES.map((s) => <ellipse key={s} className="fur" cx={60 + s * 31} cy="97" rx="10" ry="7" />)}</> : body}
      {mood === "asking" && <><path className="mark" d="M101 11a8 8 0 1 1 11.5 7.2q-3.5 1.8-3.5 5.8" /><path className="mark" d="M109 33v.1" /></>}
      {mood === "waiting" && <path className="z" d="M98-5h9l-9 10h9M113-19h6.5l-6.5 7.5h6.5" />}
    </svg>
  );
}
