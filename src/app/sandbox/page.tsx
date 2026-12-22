import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Sandbox } from "@/sandbox/Sandbox";

export const metadata: Metadata = { title: "Sandbox", description: "Write a small Go program, decide which goroutine runs next, and see every way it can end. With 12 challenges, checked in every order Go allows." };

const known: [string, string[]][] = [
  ["Goroutines", ["go func() { … }()", "go worker(i, jobs)", "wg.Go(func() { … })"]],
  ["Channels", ["make(chan int, 3)", "ch <- v", "v, ok := <-ch", "close(ch)", "for v := range ch", "select"]],
  ["Sharing", ["sync.Mutex", "sync.WaitGroup", "count++", "count += 2"]],
  ["Time and stopping", ["time.Sleep", "time.After", "context.WithCancel", "context.WithTimeout"]],
  ["Everything else", ["if, for and switch", "defer", "break, continue and return", "const and var", "your own functions", "len and cap", "int, float64, string and bool", "fmt.Println", "fmt.Printf"]],
];

export default function SandboxPage() {
  return (
    <>
      <SiteHeader page="sandbox" />
      <main id="main" className="gutter">
        <div className="grid items-end gap-x-10 gap-y-3 pt-[clamp(24px,2vw,30px)] pb-[clamp(18px,1.6vw,24px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
          <h1 className="font-display text-[clamp(34px,3.2vw,46px)] leading-[1.02] font-semibold tracking-[-0.015em]">Sandbox</h1>
          <p className="max-w-[64ch] text-[18px] leading-normal text-mute text-pretty">Write a small program, or fix one from the <a href="#challenges" className="text-ink underline decoration-line underline-offset-4 hover:decoration-chan">challenges</a>. You decide who runs next, and every choice you get is one that Go could make too.</p>
        </div>
        <Sandbox />
        <section className="grid gap-x-10 gap-y-5 border-t border-line py-[clamp(30px,3.4vw,50px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
          <div>
            <h2 className="max-w-[17ch] font-display text-[clamp(26px,2.7vw,36px)] leading-[1.08] font-semibold tracking-[-0.01em] text-balance">What you can use</h2>
            <p className="mt-3 max-w-[38ch] text-mute text-pretty">The sandbox understands the part of Go that these lessons are about. If it doesn’t know something, it tells you which line, and what you could use instead.</p>
          </div>
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
            {known.map(([name, items]) => (
              <div key={name} className="contents">
                <dt className="font-semibold max-sm:-mb-3">{name}</dt>
                <dd className="flex flex-wrap gap-x-5 gap-y-1 text-mute">{items.map((i) => (/[(.<+]|^select$|^defer$|^for v/.test(i) ? <code key={i}>{i}</code> : <span key={i}>{i}</span>))}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
