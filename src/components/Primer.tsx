import { Rich } from "@/player/Rich";
import { highlight } from "./highlight";
import { Legend } from "./Legend";
import { TOKEN } from "./tokens";

/** Everything a lesson takes for granted: the Go it uses piece by piece, the new words, and how to read the drawing. */
export async function Primer({ code, channels = [], words, legend }: {
  code: [code: string, meaning: string][]; /** Names to color as channels. */ channels?: string[]; words: [word: string, meaning: string][]; /** Shows the key to the drawing right away. */ legend?: "open";
}) {
  const rows = await Promise.all(code.map(async ([text, meaning]) => ({ text, meaning, lines: await highlight(text, channels) })));
  return (
    <>
      <section className="grid gap-x-10 gap-y-4 pb-[clamp(30px,3.4vw,50px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
        <h2 className="max-w-[17ch] font-display text-[clamp(26px,2.7vw,36px)] leading-[1.08] font-semibold tracking-[-0.01em] text-balance">The code, piece by piece</h2>
        <div className="max-w-[46rem]">
          <dl className="border-t border-line">
            {rows.map(({ text, meaning, lines }) => (
              <div key={text} className={`grid gap-x-8 gap-y-1.5 border-b border-line py-4 ${Math.max(...text.split("\n").map((l) => l.length)) > 27 ? "" : "sm:grid-cols-[16.5rem_minmax(0,1fr)]"}`}>
                <dt tabIndex={-1} className="overflow-x-auto font-mono text-[15px] leading-[1.65] font-medium whitespace-pre [font-variant-ligatures:none] [tab-size:3]">
                  {lines.map((tokens, i) => <span key={i} className="block">{tokens.length ? tokens.map(([t, kind], k) => <span key={k} className={TOKEN[kind]}>{t}</span>) : " "}</span>)}
                </dt>
                <dd className="text-[17px] leading-[1.5] text-pretty"><Rich>{meaning}</Rich></dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-9 mb-3 font-display text-[21px] font-semibold">{words.length > 1 ? "New words" : "A new word"}</h3>
          <dl className="border-t border-line">
            {words.map(([word, meaning]) => (
              <div key={word} className="grid gap-x-8 gap-y-0.5 border-b border-line py-3.5 sm:grid-cols-[16.5rem_minmax(0,1fr)]">
                <dt className="text-[17px] leading-[1.5] font-semibold">{word}</dt>
                <dd className="text-[17px] leading-[1.5] text-pretty"><Rich>{meaning}</Rich></dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <Legend open={legend === "open"} />
      <div id="watch" className="scroll-mt-5" />
    </>
  );
}
