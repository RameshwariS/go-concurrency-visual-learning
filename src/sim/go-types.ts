import type { Val } from "./types";

/**
 * Types are kept as text, the way they are written in Go: `int`, `chan string`, `<-chan int`, `*sync.WaitGroup`.
 * A fixed value that can still become several types starts with `untyped`. `?` means "not known", and fits everywhere.
 */
export type Type = string;

const CHAN = /^(<-chan|chan<-|chan) (.+)$/;
export const isChan = (t: Type) => CHAN.test(t);
export const elem = (t: Type): Type => CHAN.exec(t)?.[2] ?? "?";
export const canSendOn = (t: Type) => !t.startsWith("<-chan ");
export const canReceiveFrom = (t: Type) => !t.startsWith("chan<- ");

const INT = /^(u?int(8|16|32|64)?|byte|rune|time\.Duration|untyped int)$/;
const FLOAT = /^(float(32|64)|untyped float)$/;
export const isInt = (t: Type) => INT.test(t);
export const isNumber = (t: Type) => INT.test(t) || FLOAT.test(t);
export const isBool = (t: Type) => t === "bool" || t === "untyped bool" || t === "?";
export const isText = (t: Type) => t === "string" || t === "untyped string";
const isUntyped = (t: Type) => t.startsWith("untyped ");

/** Types that a variable, a parameter or a channel can have here. */
export const isKnown = (t: Type): boolean =>
  isChan(t) ? isKnown(elem(t)) : t.startsWith("[]") ? isKnown(t.slice(2)) : /^\*?sync\.(WaitGroup|Mutex)$/.test(t) || isNumber(t) || /^(string|bool|error|any|struct\{\}|time\.Time|context\.(Context|CancelFunc)|func)$/.test(t);

/** The type a variable gets from `x := value`. */
export const settled = (t: Type): Type => ({ "untyped int": "int", "untyped float": "float64", "untyped string": "string", "untyped bool": "bool" })[t] ?? t;

/** Whether Go lets a value of type `from` go where `to` is wanted. `value` is known for fixed values only. */
export function fits(from: Type, to: Type, value?: Val): boolean {
  if (from === to || from === "?" || to === "?" || to === "any") return true;
  if (isChan(from) && isChan(to)) return from.startsWith("chan ") && elem(from) === elem(to);
  switch (from) {
    case "untyped int": return isNumber(to);
    case "untyped float": return FLOAT.test(to) || (isInt(to) && Number.isInteger(value));
    case "untyped string": return to === "string";
    case "untyped bool": return to === "bool";
    case "untyped nil": return isChan(to) || to === "error" || to === "func" || to.startsWith("*");
  }
  return false;
}

/** The type two sides of an operator share, or nothing if Go refuses to mix them. */
export function shared(a: Type, b: Type, av?: Val, bv?: Val): Type | undefined {
  if (a === "?" || b === "?") return a === "?" ? b : a;
  if (isUntyped(a) && isUntyped(b) && isNumber(a) && isNumber(b)) return a === b ? a : "untyped float";
  return fits(a, b, av) ? b : fits(b, a, bv) ? a : undefined;
}

/** How a type reads in a sentence. */
export const called = (t: Type) => { const s = settled(t); return `${/^[aeiou]/.test(s) ? "an" : "a"} \`${s}\``; };

/** The way Go prints a time.Duration, from milliseconds. */
export function duration(ms: number): string {
  if (!ms) return "0s";
  const [sign, n] = [ms < 0 ? "-" : "", Math.abs(ms)];
  const short = (x: number) => String(Number(x.toFixed(9)));
  if (n < 0.001) return `${sign}${short(n * 1e6)}ns`;
  if (n < 1) return `${sign}${short(n * 1e3)}µs`;
  if (n < 1000) return `${sign}${short(n)}ms`;
  const [h, m] = [Math.floor(n / 3_600_000), Math.floor(n / 60_000) % 60];
  return `${sign}${h ? `${h}h` : ""}${h || m ? `${m}m` : ""}${short((n % 60_000) / 1000)}s`;
}
export const shown = (v: Val, t: Type) => (t === "time.Duration" ? duration(Number(v)) : String(v));

/** One placeholder of a Printf text, such as `%d` or `%-5s`. */
export interface Verb { verb: string; write: (v: Val, t: Type) => string; takes: (t: Type) => boolean; wants: string }

/** Splits `"got %d\n"` into plain text and placeholders. An unknown placeholder comes back as its own text in `unknown`. */
export function format(text: string): { parts: (string | Verb)[]; unknown?: string } {
  const parts: (string | Verb)[] = [];
  let at = 0;
  for (const m of text.matchAll(/%([-+0]*)(\d*)(?:\.(\d+))?(.?)/gsu)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    at = m.index + m[0].length;
    const [whole, flags, width, digits, verb] = m;
    if (verb === "%") { parts.push("%"); continue; }
    const pad = (s: string) => (flags.includes("-") ? s.padEnd(Number(width)) : flags.includes("0") && verb !== "s" ? s.replace(/^-?/, (sign) => sign + "0".repeat(Math.max(0, Number(width) - s.length))) : s.padStart(Number(width)));
    const plus = (s: string, v: Val) => (flags.includes("+") && Number(v) >= 0 ? `+${s}` : s);
    const kinds: Record<string, Omit<Verb, "verb">> = {
      d: { takes: (t) => isInt(t) && t !== "time.Duration", wants: "a whole number", write: (v) => pad(plus(String(v), v)) },
      s: { takes: (t) => isText(t) || t === "error" || t === "time.Duration", wants: "text", write: (v, t) => pad(shown(v, t)) },
      q: { takes: isText, wants: "text", write: (v) => pad(JSON.stringify(v)) },
      t: { takes: isBool, wants: "true or false", write: (v) => pad(String(v)) },
      f: { takes: (t) => isNumber(t) && !isInt(t), wants: "a number with a decimal point", write: (v) => pad(plus(Number(v).toFixed(digits ? Number(digits) : 6), v)) },
      v: { takes: () => true, wants: "any value", write: (v, t) => pad(shown(v, t)) },
    };
    if (!kinds[verb] || (digits && verb !== "f")) return { parts, unknown: whole };
    parts.push({ verb: whole, ...kinds[verb] });
  }
  if (at < text.length) parts.push(text.slice(at));
  return { parts };
}
