import type { Telling } from "@/scenarios/types";
import type { Val, Wait } from "@/sim";

const code = (s: string) => `\`${s}\``;
/** Text gets quotes, so it doesn't read as part of the sentence. */
const quote = (v: Val) => (typeof v === "string" ? `“${v}”` : String(v));
const words = ["no", "one", "two", "three", "four", "five", "six"];
/** Small numbers read better as words. */
export const count = (n: number, one: string, many = `${one}s`) => `${words[n] ?? n} ${n === 1 ? one : many}`;

/** A sentence for any event. Lessons override the ones they want to say better. */
export function narrate({ event: e, snap, name }: Telling): string {
  const who = "g" in e ? code(name(e.g)) : "";
  switch (e.type) {
    case "start": return `The program starts with one goroutine: ${who}.`;
    case "make": return e.cap ? `${who} makes ${code(e.ch)} with room for ${count(e.cap, "value")}.` : `${who} makes ${code(e.ch)}, a channel with no buffer.`;
    case "nil": return `${code(e.ch)} is nil. There is no channel behind it.`;
    case "let": return `${who} sets ${code(e.name)} to ${quote(e.token.value)}.`;
    case "spawn": return `${who} starts ${code(name(e.child))}. From here, Go may run either one first.`;
    case "block": return `${who} has to stop. It is ${waitingFor(e.wait, snap.channels[e.wait.on[0]]?.cap)}.`;
    case "meet": return `${code(name(e.from))} and ${code(name(e.to))} are both at ${code(e.ch)}, so the value can cross.`;
    case "pass": return `${quote(e.token.value)} passes from ${code(name(e.from))} to ${code(name(e.to))}.`;
    case "put": return e.woke ? `The free slot goes to ${who}, which was waiting. It can carry on.` : `There is room in ${code(e.ch)}, so ${who} leaves ${quote(e.token.value)} there and carries on.`;
    case "take": return `${who} takes ${quote(e.token.value)} from ${code(e.ch)}.`;
    case "zero": return `${code(e.ch)} is closed and empty, so ${who} gets the zero value.`;
    case "close": return `${who} closes ${code(e.ch)}.`;
    case "ctx": return e.ms === null ? `${who} makes a context that can be canceled.` : `${who} makes a context that ends by itself after ${e.ms} ms.`;
    case "cancel": return e.again ? `${who} calls \`cancel\` again, which does nothing.` : `${who} calls \`cancel\`, which closes ${code(e.ch)}.`;
    case "tick": return `Nobody can run, so time moves on by ${e.ms} ms.`;
    case "running": return "This would go on forever, so the simulation stops watching here.";
    case "default": return `No case is ready, so ${who} takes the default.`;
    case "err": return `${who} asks whether the context has ended. It hasn’t yet, so \`Err()\` gives \`nil\`.`;
    case "len": return `${who} looks into ${code(e.ch)}. ${e.token.value ? `Right now, ${count(Number(e.token.value), "value")} ${e.token.value === 1 ? "is" : "are"} waiting in it.` : "Right now, no values are waiting in it."}`;
    case "print": return `${who} prints ${code(e.text)}.`;
    case "wg.add": return `${who} raises the counter to ${e.count}.`;
    case "wg.done": return e.count ? `${who} is done, so the counter drops to ${e.count}.` : e.woke.length ? `${who} is done. The counter reaches zero, so ${code(name(e.woke[0]))} can go on.` : `${who} is done, and the counter reaches zero.`;
    case "wg.pass": return `The counter is already zero, so ${who} does not wait.`;
    case "lock": return `${who} takes the lock.`;
    case "unlock": return `${who} releases the lock.`;
    case "read": return `${who} reads ${e.token.value} from ${code(e.mem)}.`;
    case "write": return `${who} writes ${e.token.value} to ${code(e.mem)}.`;
    case "end": return `${who} has nothing left to do, so it finishes.`;
    case "exit": return e.stopped.length ? `${who} returns, and the program ends. Anything still running is stopped.` : `${who} returns, and the program ends.`;
    case "panic": return `${who} panics: ${e.message}. The whole program stops.`;
    case "deadlock": return "Every goroutine is waiting and none can move. Go stops the program.";
  }
}

/** Short enough to sit next to a goroutine on the stage. */
export function waitingFor(w: Wait, cap = 0): string {
  switch (w.kind) {
    case "send": return cap ? "waiting for a free slot" : "waiting for a receiver";
    case "recv": return "waiting for a sender";
    case "nil-send": case "nil-recv": case "select-empty": return "waiting forever";
    case "select": return "waiting for any case";
    case "wg": return "waiting for the counter";
    case "lock": return "waiting for the lock";
    case "sleep": return "sleeping";
  }
}

const length = (s: string) => (s ? s.split(/\s+/).length : 0);
/** How long a step stays up at normal speed. A sentence that came up before needs less time. */
export const dwell = ({ says, whys }: { says: string[]; whys?: string[] }, i: number) =>
  (says.indexOf(says[i]) < i ? 1000 : Math.min(2700, 750 + length(says[i]) * 105)) + Math.min(1500, length(whys?.[i] ?? "") * 80);
