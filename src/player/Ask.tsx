import type { Ref } from "react";
import { Gopher } from "@/components/Gopher";
import type { Question } from "@/scenarios/types";
import { Rich } from "./Rich";

/** The parts of a question that take up room on the page. */
export interface Asked { ask: string; options: string[] }

/** The gopher asks what you think happens next, and reacts to your answer. It covers the caption until it is answered. */
export function Ask({ question, picked, onAnswer, onReveal, watchRef }: { question: Question; /** The answer that was chosen, if any. */ picked?: Question["options"][number]; onAnswer: (i: number) => void; onReveal: () => void; watchRef: Ref<HTMLButtonElement> }) {
  return (
    <div role="group" aria-label="What happens next?" className="player-ask">
      {picked ? (
        <div className="flex items-center justify-between gap-x-5 gap-y-4 @max-[560px]:flex-col @max-[560px]:items-start">
          <Gopher mood={picked.correct ? "happy" : "unsure"} className="" />
          <div id="why" className="flex-1">
            <p className="h3">{picked.correct ? "Correct" : "Not quite"}</p>
            <p className="read-note mt-1"><Rich>{picked.why}</Rich></p>
          </div>
          <button ref={watchRef} type="button" aria-describedby="why" onClick={onReveal} className="btn btn-solid flex-none">Watch it happen</button>
        </div>
      ) : <Form ask={question.ask} options={question.options.map((o) => o.text)} onAnswer={onAnswer} onReveal={onReveal} />}
    </div>
  );
}

/** Keeps room for every question of a player, so the page doesn't move when one comes up. */
export const AskRoom = ({ asks }: { asks: Asked[] }) => asks.map((a) => <div key={a.ask} className="player-ask invisible" aria-hidden="true"><Form {...a} /></div>);

/** Without `onAnswer` this only takes up room. */
function Form({ ask, options, onAnswer, onReveal }: Asked & { onAnswer?: (i: number) => void; onReveal?: () => void }) {
  const skip = <button type="button" onClick={onReveal} className="link min-h-8">Skip and show me</button>;
  return (
    <>
      <div className="flex items-center gap-x-5">
        <Gopher mood="asking" className="" />
        <p className="h3 flex-1"><Rich>{ask}</Rich></p>
        <div className="flex-none self-start @max-[560px]:hidden">{skip}</div>
      </div>
      <div className="grid grid-cols-3 gap-2 @max-[560px]:grid-cols-1">
        {options.map((text, i) => <button key={text} type="button" onClick={() => onAnswer?.(i)} className="btn btn-line justify-start rounded-[20px] text-left">{text}</button>)}
      </div>
      <div className="@min-[561px]:hidden">{skip}</div>
    </>
  );
}
