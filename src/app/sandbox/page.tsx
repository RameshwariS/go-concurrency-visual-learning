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
        <div className="flex flex-wrap items-baseline gap-x-10 gap-y-2 pt-5 pb-4">
          <h1 className="h1">Sandbox</h1>
          <p className="read-note max-w-[80ch] flex-1 basis-[22rem]">Write a small program, or fix one from the <a href="#challenges" className="link">challenges</a>. You decide who runs next, and every choice you get is one that Go could make too.</p>
        </div>
        <Sandbox>
          <section>
            <h2 className="h2">What you can use</h2>
            <p className="read-note mt-3">The sandbox understands the part of Go that these lessons are about. If it doesn’t know something, it tells you which line, and what you could use instead.</p>
            <dl className="mt-4 grid border-b border-line sm:grid-cols-[9.5rem_minmax(0,1fr)]">
              {known.map(([name, items]) => (
                <div key={name} className="contents">
                  <dt className="border-t border-line pt-2.5 font-bold sm:pb-2.5">{name}</dt>
                  <dd className="flex flex-wrap gap-x-5 gap-y-1 border-line pb-2.5 text-mute sm:border-t sm:pt-2.5">{items.map((i) => (/[(.<+]|^select$|^defer$|^for v/.test(i) ? <code key={i}>{i}</code> : <span key={i}>{i}</span>))}</dd>
                </div>
              ))}
            </dl>
          </section>
        </Sandbox>
      </main>
      <SiteFooter />
    </>
  );
}
