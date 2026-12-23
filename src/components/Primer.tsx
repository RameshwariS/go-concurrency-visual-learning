import { anchor, CODE } from "@/content/anchor";
import { Rich } from "@/player/Rich";
import { Code } from "./Code";
import { highlight } from "./highlight";
import { Legend } from "./Legend";

/** Everything a lesson takes for granted: the Go it uses piece by piece, the new words, and how to read the drawing. */
export async function Primer({ code, channels = [], words, legend }: {
  code: [code: string, meaning: string][]; /** Names to color as channels. */ channels?: string[]; words: [word: string, meaning: string][]; /** Shows the key to the drawing right away. */ legend?: "open";
}) {
  const rows = await Promise.all(code.map(async ([text, meaning]) => ({ text, meaning, lines: await highlight(text, channels) })));
  return (
    <>
      <section id={anchor(CODE)} className="sec">
        <h2 className="h2">{CODE}</h2>
        <dl className="mt-4 border-t border-line">
          {rows.map(({ text, meaning, lines }) => (
            <div key={text} className={`grid gap-x-8 gap-y-1 border-b border-line py-3.5 ${Math.max(...text.split("\n").map((l) => l.length)) > 26 ? "" : "sm:grid-cols-[16.5rem_minmax(0,1fr)]"}`}>
              <dt tabIndex={-1} className="overflow-x-auto font-mono text-ui leading-[1.65] font-medium whitespace-pre [font-variant-ligatures:none] [tab-size:3]"><Code lines={lines} /></dt>
              <dd className="read-note"><Rich>{meaning}</Rich></dd>
            </div>
          ))}
        </dl>
      </section>
      <aside aria-label="New words" className="words sec">
        <h3 className="h3">{words.length > 1 ? "New words" : "A new word"}</h3>
        <dl className="mt-3">
          {words.map(([word, meaning]) => (
            <div key={word} className="border-t border-line py-3">
              <dt className="font-bold">{word}</dt>
              <dd className="mt-0.5 read-note"><Rich>{meaning}</Rich></dd>
            </div>
          ))}
        </dl>
      </aside>
      <Legend open={legend === "open"} />
      <div id="watch" className="scroll-mt-5" />
    </>
  );
}
