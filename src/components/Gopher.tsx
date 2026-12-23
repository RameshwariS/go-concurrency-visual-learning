import { useId } from "react";

/** How things stand. Go calls waiting goroutines "asleep", so `waiting` sleeps, in a cap with the stripes that mean the same on a lane. */
export type Mood = "calm" | "asking" | "happy" | "unsure" | "waiting" | "stuck";

const LEFT = "M25 82Q15 86 17 95", RIGHT = "M95 82Q105 86 103 95";
const ARMS: Record<Mood, string[]> = {
  calm: [LEFT, RIGHT], asking: [LEFT, "M95 84Q91 95 77 90"], happy: ["M24 76Q8 72 6 57", "M96 76Q112 72 114 57"],
  unsure: ["M25 84Q29 95 43 91", "M95 84Q91 95 77 91"], waiting: ["M26 85Q33 96 47 94", "M94 85Q87 96 73 94"], stuck: ["M24 78Q8 79 3 70", "M96 78Q112 79 117 70"],
};
/** Where the eyes look, from the middle. */
const LOOK: Partial<Record<Mood, [number, number]>> = { calm: [0, 1], asking: [3, -3.5], unsure: [-4, 2] };
const EYES = [41, 79];

/**
 * The gopher. It asks the questions, points out mistakes and shows how you are doing. Whatever it shows is always said
 * in words next to it, so screen readers skip it. Based on the Go gopher by Renée French (CC BY 4.0).
 */
export function Gopher({ mood = "calm", peek, look = LOOK[mood] ?? [0, 0], className = "h-16" }: {
  mood?: Mood; /** Looks over the edge it stands on, and holds on with both paws. */ peek?: boolean; look?: [number, number]; /** At least the height. The width follows. */ className?: string;
}) {
  const stripes = useId();
  const [x, y] = look;
  const body = (
    <g className="gopher-body">
      <g className="hair">{[0, 1].map((k) => <path key={k} d="M58 13Q57 3 49 3M62 13Q64 2 72 4" />)}</g>
      {[30, 90].map((cx) => <g key={cx}><circle className="fur" cx={cx} cy="25" r="11" /><circle className="deep" cx={cx} cy="25" r="5" /></g>)}
      <path className="fur" d="M60 11C85 11 99 30 100 57C101 90 90 112 60 112C30 112 19 90 20 57C21 30 35 11 60 11Z" />
      <ellipse className="belly" cx="60" cy="96" rx="24" ry="14.5" />
      {!peek && [41, 79].map((cx) => <ellipse key={cx} className="tan" cx={cx} cy="112" rx="13" ry="6.5" />)}

      {EYES.map((cx) => (
        <g key={cx}>
          {mood === "happy" ? <path className="lash" d={`M${cx - 11} 55q11-15 22 0`} />
            : mood === "waiting" ? <path className="lash" d={`M${cx - 11} 52q11 10 22 0`} />
              : <circle className="eye" cx={cx} cy="51" r="17" />}
          {mood === "stuck" && <path className="swirl" d={`M${cx} 51c3-3 7 1 4 5s-11 3-11-4 8-12 15-7 5 15-2 18`} />}
          {(mood === "calm" || mood === "asking" || mood === "unsure") && (
            <g className="pupil" style={{ transform: `translate(${x}px, ${y}px)` }}>
              <circle className="dot" cx={cx} cy="51" r="11" /><circle className="shine" cx={cx - 3.5} cy="47" r="4" /><circle className="shine" cx={cx + 4} cy="55.5" r="1.9" />
            </g>
          )}
        </g>
      ))}
      {[29, 91].map((cx) => <ellipse key={cx} className="blush" cx={cx} cy="73.5" rx="6.5" ry="4.4" />)}

      {mood === "happy" ? <><path className="mouth" d="M48 76Q60 97 72 76Z" /><path className="tongue" d="M53.5 85Q60 80 66.5 85Q60 91 53.5 85Z" /></> : mood === "stuck" ? <path className="ink" d="M50 83q3.3-5 6.6 0t6.6 0t6.6 0" /> : mood === "waiting" ? <ellipse className="mouth" cx="60" cy="81" rx="3.4" ry="4" /> : null}
      {(mood === "calm" || mood === "asking") && <path className="ink" d="M48.5 77Q53 83 60 79Q67 83 71.5 77" />}
      {(mood === "calm" || mood === "asking" || mood === "unsure" || mood === "happy") && <path className="tooth" d="M55 75h10v6.5a2.5 2.5 0 0 1-2.5 2.5h-5a2.5 2.5 0 0 1-2.5-2.5zM60 76v7" />}
      <ellipse className="tan" cx="60" cy="71" rx="11.5" ry="7" />
      <ellipse className="dot" cx="60" cy="66.5" rx="5.6" ry="4" />

      {mood === "unsure" && <><path className="lash" d="M29 30l12-5M91 30l-12-5" /><path className="drop" d="M104 24q7 10 0 13q-7-3 0-13z" /></>}
      {mood === "waiting" && (
        <>
          <pattern id={stripes} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" className="cap-light" /><rect width="4.5" height="9" className="cap-dark" /></pattern>
          <path d="M27 31C30 10 48-3 68-1C90 1 107 14 109 36C101 28 96 27 93 31Z" fill={`url(#${stripes})`} />
          <path className="cap-light" d="M24 32Q60 16 96 32Q99 34 97 37Q95 40 91 38Q60 25 29 38Q25 40 23 37Q21 34 24 32Z" />
          <circle className="cap-light" cx="109" cy="41" r="7" />
        </>
      )}
      {!peek && ARMS[mood].map((d) => <g key={d} className="arm"><path d={d} /><path d={d} /></g>)}
    </g>
  );
  return (
    <svg viewBox={peek ? "0 0 120 90" : "0 0 120 120"} className={`gopher flex-none ${className}`} data-mood={mood} data-peek={peek || undefined} aria-hidden="true">
      {peek ? <><svg x="-20" y="-30" width="160" height="120" viewBox="-20 -30 160 120">{body}</svg>{[24, 96].map((cx) => <path key={cx} className="tan" d={`M${cx - 9} 90a9 8 0 0 1 18 0v2a4.5 4.5 0 0 1-9 0a4.5 4.5 0 0 1-9 0z`} />)}</> : body}
      {mood === "asking" && <g className="bubble-of"><path d="M90 27L86 39L99 31Z" /><circle cx="103" cy="17" r="15.5" /><path className="ink" d="M98.2 13.4a5 5 0 1 1 7 4.7q-2.1 1.1-2.1 3.3" /><circle className="dot" cx="103.1" cy="25.8" r="2" /></g>}
      {mood === "waiting" && <path className="z" d="M100-6h9l-9 10h9M114-18h6.5l-6.5 7.5h6.5" />}
      {mood === "happy" && <path className="heart" d="M108 27c-9-6-10-14-4.5-14.5q3.5 0 4.5 4q1-4 4.5-4c5.5.5 4.5 8.5-4.5 14.5z" />}
    </svg>
  );
}
