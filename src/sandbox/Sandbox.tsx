"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { Caption, CaptionRoom } from "@/player/Caption";
import { CodePanel } from "@/player/CodePanel";
import { heights, type Session } from "@/player/session";
import { Rich } from "@/player/Rich";
import { hue, SHAPES } from "@/player/shapes";
import { Stage } from "@/player/Stage";
import { Trace } from "@/player/Trace";
import { Output, Transport } from "@/player/Transport";
import { usePlayback } from "@/player/usePlayback";
import type { Fix } from "@/sim";
import { Challenge, Challenges } from "./Challenge";
import { challenges } from "./challenges";
import { color } from "./color";
import { Editor } from "./Editor";
import { examples } from "./examples";
import { challengeOf, fromHash, picksOf, toHash, wholeFile } from "./link";
import { nextUp, survey, wayOf, type NextUp, type Problem, type Survey, type Way } from "./open";
import { createBench, remembered } from "./store";

export function Sandbox() {
  const [store] = useState(createBench);
  const s = useStore(store);
  const { text, program, session, problem, index, playing, speed } = s;
  const snap = session.run.snapshots[index];
  const atEnd = index === session.run.snapshots.length - 1;
  const typing = !problem && text !== program.source;
  usePlayback(store, s);

  // A link to a program or a challenge wins over the text from the last visit.
  useEffect(() => {
    const { challenge: open, code } = remembered();
    if (code) store.getState().load({ code, picks: [] });
    const arrive = () => {
      const [shared, challenge] = [fromHash(location.hash), challengeOf(location.hash)];
      if (shared) store.getState().load(shared, true);
      else if (challenge) store.getState().take(challenge);
      else return false;
      history.replaceState(null, "", location.pathname);
      return true;
    };
    if (!arrive() && open) store.getState().take(open);
    const listen = () => { arrive(); };
    window.addEventListener("hashchange", listen);
    return () => window.removeEventListener("hashchange", listen);
  }, [store]);

  useEffect(() => {
    const timer = setTimeout(s.check, 350);
    return () => clearTimeout(timer);
  }, [text, s.check]);

  const lines = useMemo(() => color(text, program.channelNames), [text, program]);
  const size = useSteadySize(session, program.source);
  const next = nextUp(session, index);
  /** The step with the longest row of buttons. Its room is kept free, so the page doesn't move when it comes. */
  const most = useMemo(() => {
    const all = session.run.snapshots.map((_, i) => nextUp(session, i));
    const length = (n: NextUp[]) => n.flatMap((x) => x.options).reduce((sum, o) => sum + o.label.length + 7, 0);
    return all.reduce((a, b) => (length(b) > length(a) ? b : a));
  }, [session]);
  const off = !!problem;
  const example = examples.findIndex((e) => e.code === text);
  const found = useSurvey(program);
  const challenge = challenges.find((c) => c.id === s.challenge);
  const player = useRef<HTMLDivElement>(null);
  const show = () => {
    if (player.current!.getBoundingClientRect().top < 0) player.current!.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const follow = (picks: number[]) => { s.follow(picks); show(); };
  /** Goes through the text field, so that the browser's undo can take it back. */
  const repair = ({ edits }: Fix) => {
    const field = player.current!.querySelector("textarea")!;
    field.focus({ preventScroll: true });
    for (const { from, to, text } of [...edits].sort((a, b) => b.from - a.from)) {
      field.setSelectionRange(from, to);
      if (text) document.execCommand("insertText", false, text); else document.execCommand("delete");
    }
    // On a phone, the keyboard would cover what just changed.
    if (matchMedia("(pointer: coarse)").matches) field.blur();
    s.check();
  };

  return (
    <>
      <div ref={player} className="player overflow-clip rounded-[14px] border border-line bg-bg" role="group" aria-label="Sandbox"
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); s.check(); store.getState().play(); return; }
          if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey || e.altKey) return;
          if (e.key === "ArrowRight") s.seek(index + 1);
          else if (e.key === "ArrowLeft") s.seek(index - 1);
          else return;
          e.preventDefault();
        }}
      >
        <div className="player-grid sandbox-grid">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line px-5 py-2.5 text-[15px] [grid-area:bar] @max-[900px]:px-4 @max-[560px]:gap-x-3">
            <label className="flex min-w-0 items-center gap-2.5 @max-[560px]:grow @max-[560px]:basis-36">
              <span className="text-mute @max-[560px]:sr-only">Program</span>
              <select value={challenge ? challenge.id : example < 0 ? "mine" : example} className="h-11 min-w-0 rounded-[9px] border border-line bg-bg px-3 font-semibold @max-[560px]:w-full"
                onChange={({ target: { value } }) => (value === "mine" ? s.load({ code: s.mine!, picks: [] }) : /^\d+$/.test(value) ? s.load({ code: examples[Number(value)].code, picks: [] }, true) : s.take(value))}>
                {(challenge ? s.mine !== null : example < 0) && <option value="mine">Your program</option>}
                <optgroup label="Examples">{examples.map((e, i) => <option key={e.name} value={i}>{e.name}</option>)}</optgroup>
                <optgroup label="Challenges">{challenges.map((c, i) => <option key={c.id} value={c.id}>{i + 1}. {c.name}</option>)}</optgroup>
              </select>
            </label>
            {s.replaced !== null && <button type="button" onClick={s.undo} className="min-h-11 font-medium underline underline-offset-4 hover:text-chan">Bring back my code</button>}
            <ShareButton code={text} picks={off || typing ? [] : picksOf(session.run)} />
          </div>

          {challenge && <Challenge key={challenge.id} challenge={challenge} session={session} text={text} survey={found} shown={s.shown} off={off || typing} onWatch={follow} onSwap={s.swap} onTake={s.take} />}

          <div className="player-stage bg-stage transition-opacity [grid-area:stage]" data-tall style={{ "--wide": `${size.wide}px`, "--tight": `${size.tight}px` } as React.CSSProperties}>
            <div className={`transition-opacity ${off ? "opacity-30" : ""}`}><Stage session={session} snap={snap} speed={speed} tall={size.wide} /></div>
          </div>

          <div className="player-say grid grid-cols-[minmax(0,1fr)] items-start bg-stage px-7 pt-1 pb-5 *:[grid-area:1/1] [grid-area:say] @max-[900px]:px-[18px]">
            <CaptionRoom texts={size.texts} />
            <div aria-live="polite">
              {problem ? (
                <>
                  <p className="flex h-6 items-center text-[16px] font-semibold text-fault">Can’t run this yet</p>
                  <p className="mt-1 max-w-[38em] font-display text-[clamp(19px,1.95cqi,22px)] leading-[1.32] font-medium text-pretty">The note under your code says what to change.</p>
                  <p className="mt-2 max-w-[62ch] text-[16px] leading-[1.45] text-mute text-pretty">Until then, the picture shows the last version that worked.</p>
                </>
              ) : <Caption session={session} snap={snap} />}
            </div>
          </div>

          <div className={`grid min-h-[112px] @max-[900px]:min-h-[124px] @max-[560px]:min-h-[136px] @max-[345px]:min-h-[178px] grid-cols-[minmax(0,1fr)] content-center items-center border-t border-line bg-stage px-7 py-3 *:[grid-area:1/1] [grid-area:next] @max-[900px]:px-[18px] ${off ? "*:opacity-30" : ""}`} inert={off}>
            <div className="invisible" aria-hidden="true"><Choices next={most} /></div>
            <Next next={next} session={session} index={index} atEnd={atEnd} onChoose={s.choose} onSeek={s.seek} />
          </div>

          <div className="timeline [grid-area:trace]" inert={off}>
            <div className={off ? "opacity-30" : ""}>
              <Trace session={session} rows={size.rows} index={index} last={session.run.snapshots.length - 1} speed={speed} playing={playing} onSeek={s.seek} onToggle={() => (playing ? s.pause() : s.play())} />
            </div>
          </div>

          <Transport name="sandbox" playing={playing} waiting={off} atStart={index === 0} atEnd={atEnd} speed={speed} onStep={(by) => s.seek(index + by)} onToggle={() => (playing ? s.pause() : s.play())} onSpeed={s.setSpeed} />

          <div className="flex min-w-0 flex-col border-r border-line [grid-area:code] @max-[700px]:border-t @max-[700px]:border-r-0">
            <CodePanel lines={lines} rows={Math.max(lines.length, 14)} session={session} snap={off || typing ? null : snap} wrong={problem?.line}>
              <Editor text={text} onChange={s.edit} wrong={!!problem?.line} />
            </CodePanel>
            <Note problem={problem} onFix={repair} />
            <Output session={session} snap={snap} />
          </div>
        </div>
      </div>
      <Ways session={session} found={found} off={off || typing} onFollow={follow} />
      <Challenges open={s.challenge} onTake={(id) => { s.take(id); show(); }} />
      <RealGo code={text} />
    </>
  );
}

/** Under the code: what is wrong with it and how to put it right, or how the editor works. */
function Note({ problem, onFix }: { problem: Problem | null; onFix: (fix: Fix) => void }) {
  return (
    <div id="editor-help" role="status" className="border-t border-line px-5 py-2.5 @max-[900px]:px-4">
      {problem ? (
        <>
          <p className="text-[15px] leading-[1.45] text-pretty">{problem.line && <b className="mr-1.5 font-semibold text-fault">Line {problem.line}</b>}<Rich>{problem.message}</Rich></p>
          {problem.fix && <button type="button" onClick={() => onFix(problem.fix!)} className="mt-2 mb-1 min-h-11 rounded-[9px] border border-line px-4 text-[15px] font-semibold hover:border-chan">{problem.fix.label}</button>}
        </>
      ) : <p className="text-[14px] text-mute">Yours to change.<span className="pointer-coarse:hidden"> Ctrl + Enter plays it. To leave the editor, press Esc and then Tab.</span></p>}
    </div>
  );
}

/** The way out of the simulation: the same program, ready for the real thing. */
function RealGo({ code }: { code: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => { setCopied(null); }, [code]);
  const file = wholeFile(code);
  return (
    <section className="grid gap-x-10 gap-y-5 border-t border-line py-[clamp(30px,3.4vw,50px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <h2 className="max-w-[17ch] font-display text-[clamp(26px,2.7vw,36px)] leading-[1.08] font-semibold tracking-[-0.01em] text-balance">Run it with real Go</h2>
      <div className="max-w-[64ch] space-y-3 text-pretty text-mute">
        <p>Here you can see everything that could happen. Real Go picks one of those orders each time. To try it, copy your program as a complete file, with the package and imports already filled in.</p>
        <p>Paste it into the <a href="https://go.dev/play/" target="_blank" rel="noreferrer" className="font-medium text-ink underline underline-offset-4 hover:text-chan">Go Playground</a>, or save it as <code>main.go</code> and run <code>go run main.go</code>. With <code>go run -race main.go</code>, Go also looks for data races.</p>
        <button type="button" onClick={() => navigator.clipboard.writeText(file).then(() => setCopied(true), () => setCopied(false))} className="min-h-11 min-w-44 rounded-[9px] border border-line px-4 font-semibold text-ink hover:border-chan">{copied ? "File copied" : "Copy the whole file"}</button>
        <span role="status" className="sr-only">{copied ? "File copied" : ""}</span>
        {copied === false && <pre className="overflow-x-auto rounded-[9px] border border-line p-4 text-[14px] text-ink select-all [tab-size:3]">{file}</pre>}
      </div>
    </section>
  );
}

/** Tries all the orders of a program. The new scene appears first, because this can take a moment. */
function useSurvey(program: Parameters<typeof survey>[0]) {
  const [found, setFound] = useState<{ of: unknown; survey: Survey } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setFound({ of: program, survey: survey(program) }), 60);
    return () => clearTimeout(timer);
  }, [program]);
  return found?.of === program ? found.survey : null;
}

/** The scene may grow while you try other orders of one program, but it never shrinks back and forth. */
function useSteadySize(session: Session, source: string) {
  const largest = useRef({ source, size: heights([session]) });
  const now = heights([session]);
  const { size } = largest.current.source === source ? largest.current : { size: now };
  const next = { wide: Math.max(size.wide, now.wide), tight: Math.max(size.tight, now.tight), rows: Math.max(size.rows, now.rows), texts: now.texts };
  useEffect(() => { largest.current = { source, size: next }; });
  return next;
}

function Mark({ of }: { of: number }) {
  return <svg viewBox="-7 -7 14 14" className="size-3 flex-none" aria-hidden="true"><path d={SHAPES[of]} fill="var(--c)" /></svg>;
}

/** The learner takes the place of Go's scheduler here. */
function Next({ next, session, index, atEnd, onChoose, onSeek }: { next: NextUp[]; session: Session; index: number; atEnd: boolean; onChoose: (at: number, value: number) => void; onSeek: (index: number) => void }) {
  if (!next.length) {
    const kind = session.run.outcome.kind;
    /** The step where the last free choice was made, so an ending can be traced back to it. */
    const last = session.run.choices.findLast((c) => c.step <= index);
    const text = !atEnd ? "There is only one thing that can happen next."
      : !last ? "That’s all. There was no choice to make in this program."
      : kind === "exit" || kind === "running" ? "That’s one way it can go. Would another choice change it?" : "This is where it ends. Would another choice have saved it?";
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className="text-mute">{text}</p>
        {atEnd && last && <button type="button" onClick={() => onSeek(last.step - 1)} className="min-h-11 rounded-[9px] border border-line bg-bg px-4 text-[15px] font-semibold hover:border-chan">Back to the last choice</button>}
      </div>
    );
  }
  return <Choices next={next} onChoose={onChoose} />;
}

/** The buttons themselves. Without `onChoose` they only take up room. */
function Choices({ next, onChoose }: { next: NextUp[]; onChoose?: (at: number, value: number) => void }) {
  return (
    <div className="space-y-2.5">
      {next.map(({ kind, options, at }) => (
        <div key={at} role="group" aria-label={!onChoose ? undefined : kind === "goroutine" ? "Who runs next" : "Which case is taken"}>
          <p className="mb-2 text-[15px]"><b className="font-semibold">{kind === "goroutine" ? "Who runs next?" : "Which case does select take?"}</b> <span className="text-mute">Go allows any of these.</span></p>
          <div className="flex flex-wrap gap-2">
            {options.map((o) => (
              <button key={o.value} type="button" onClick={() => onChoose?.(at, o.value)} style={hue(o.color)} className="flex min-h-11 items-center gap-2 rounded-full border-2 border-(--c) bg-bg px-4 text-[15px] font-semibold hover:bg-[color-mix(in_oklab,var(--c)_18%,var(--color-bg))]">
                <Mark of={o.color} />{kind === "case" ? <code>{o.label}</code> : o.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ShareButton({ code, picks }: { code: string; picks: number[] }) {
  const [state, setState] = useState<{ link: string; copied: boolean } | null>(null);
  useEffect(() => { setState(null); }, [code]);
  const share = async () => {
    const link = `${location.origin}${location.pathname}${toHash({ code, picks })}`;
    try { await navigator.clipboard.writeText(link); setState({ link, copied: true }); } catch { setState({ link, copied: false }); }
  };
  return (
    <div className="ml-auto flex items-center gap-x-3">
      <span role="status" className="sr-only">{state?.copied ? "Link copied" : ""}</span>
      {state && !state.copied && <input readOnly value={state.link} aria-label="Link to this program" onFocus={(e) => e.currentTarget.select()} className="h-11 w-52 rounded-[9px] border border-line bg-bg px-3" autoFocus />}
      <button type="button" onClick={share} className="min-h-11 min-w-30 rounded-[9px] border border-line px-4 font-semibold hover:border-chan">{state?.copied ? "Link copied" : "Copy link"}</button>
    </div>
  );
}

const KIND: Record<Way["outcome"]["kind"], string> = { exit: "Finishes", deadlock: "Deadlock", panic: "Panics", running: "Keeps running" };

/** Every way the program can end, worked out by trying all the orders. */
function Ways({ session, found: ready, off, onFollow: follow }: { session: Session; found: Survey | null; off: boolean; onFollow: (picks: number[]) => void }) {
  const showing = wayOf(session);
  const LIMIT = 8;
  const count = ready?.ways.length ?? 0;
  return (
    <section className="grid gap-x-10 gap-y-5 py-[clamp(30px,3.4vw,50px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]" aria-label="Ways this program can end">
      <div>
        <h2 className="max-w-[17ch] font-display text-[clamp(26px,2.7vw,36px)] leading-[1.08] font-semibold tracking-[-0.01em] text-balance">
          {!ready ? "Trying every order" : !count ? "It doesn’t end by itself" : !ready.complete ? `At least ${count} ways to end` : count === 1 ? "It always ends the same way" : `${count} ways this can end`}
        </h2>
        <p className="mt-3 max-w-[38ch] text-mute text-pretty">
          {!ready || count ? "Go doesn’t promise who runs first. This list comes from trying the orders it allows." : "None of the orders tried so far came to an end."}
        </p>
        {ready?.race && (
          <div className="mt-5 max-w-[40ch] border-l-4 border-fault pl-4">
            <p className="font-semibold">There is a data race on <code>{ready.race.mem}</code></p>
            <p className="mt-1 text-mute text-pretty">Two goroutines use it without waiting for each other, and at least one of them changes it.</p>
            <button type="button" disabled={off} onClick={() => follow(ready.race!.picks)} className="mt-2 min-h-11 font-semibold underline underline-offset-4 hover:text-chan">Watch it happen</button>
          </div>
        )}
      </div>
      <ol className={`divide-y divide-line border-y border-line ${count ? "" : "hidden"} ${off ? "opacity-40" : ""}`} inert={off}>
        {ready?.ways.slice(0, LIMIT).map((w) => (
          <li key={w.key} className="flex items-center gap-x-6 gap-y-1 py-2.5 max-sm:flex-wrap">
            <p className={`w-24 flex-none font-semibold ${w.outcome.kind === "exit" ? "" : "text-fault"}`}>{KIND[w.outcome.kind]}</p>
            <p className="min-w-0 flex-1 text-[15px] max-sm:order-3 max-sm:basis-full"><Printed way={w} /></p>
            {w.key === showing
              ? <span className="flex min-h-11 flex-none items-center text-[15px] text-mute max-sm:ml-auto">Showing this one</span>
              : <button type="button" onClick={() => follow(w.picks)} className="min-h-11 flex-none text-[15px] font-semibold underline underline-offset-4 hover:text-chan max-sm:ml-auto">Watch it</button>}
          </li>
        ))}
        {count > LIMIT && <li className="py-3 text-[15px] text-mute">And {ready!.complete ? "" : "at least "}{count - LIMIT} more, which differ in what they print or in what order.</li>}
      </ol>
    </section>
  );
}

function Printed({ way }: { way: Way }) {
  if (!way.output.length) return <span className="text-mute">prints nothing</span>;
  return way.output.map((line, i) => <span key={i}>{i > 0 && <span className="text-mute">, then </span>}<code>{line || "an empty line"}</code></span>);
}
