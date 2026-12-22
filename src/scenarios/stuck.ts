import { go } from "@/sim";
import { first, turns } from "./plans";
import type { Scenario } from "./types";

export const twoLocks: Scenario = {
  id: "two-locks",
  title: "Two locks, opposite order",
  explains: ["wait.lock", "deadlock"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Opposite order" }, { value: "fixed", label: "Same order" }] }],
  runs: {
    legend: "Some valid runs",
    options: [
      { key: "collide", label: "They collide", plan: turns(), when: (p) => p.version === "broken" },
      { key: "miss", label: "They miss each other", plan: first("main", "g1", "g2"), when: (p) => p.version === "broken" },
      { key: "same", label: "Any order works", plan: turns(), when: (p) => p.version === "fixed" },
    ],
  },
  build: ({ version }) => go(`
func main() {
	var a, b sync.Mutex
	var wg sync.WaitGroup

	wg.Go(func() { //@g1
		a.Lock()
		b.Lock()
		fmt.Println("g1 has both")
		b.Unlock()
		a.Unlock()
	})
	wg.Go(func() { //@g2
		${version === "broken" ? "b.Lock()\n\t\ta.Lock()" : "a.Lock()\n\t\tb.Lock()"}
		fmt.Println("g2 has both")
		${version === "broken" ? "a.Unlock()\n\t\tb.Unlock()" : "b.Unlock()\n\t\ta.Unlock()"}
	})

	wg.Wait()
}`),
  question: ({ version }, run) => (version === "broken" && run === "collide" ? {
    id: "crossed-locks", after: (e, s) => e.type === "lock" && s.mutexes.a?.holder === 1 && s.mutexes.b?.holder === 2,
    ask: "`g1` holds `a` and wants `b`. `g2` holds `b` and wants `a`. What happens?",
    options: [
      { text: "One of them gives up its lock", why: "A Mutex never lets go by itself. Only the holder can call `Unlock`, and both holders are about to wait." },
      { text: "They wait for each other forever", why: "Each one holds what the other needs, and neither can reach its `Unlock`.", correct: true },
      { text: "Go hands out the locks in turn", why: "Go can’t take a lock away from a goroutine that holds it." },
    ],
  } : undefined),
  say: ({ event: e, params, name }) => {
    const who = "g" in e ? `\`${name(e.g)}\`` : "";
    switch (e.type) {
      case "spawn": return `\`main\` starts \`${name(e.child)}\`, which needs both locks.`;
      case "lock": return `${who} takes \`${e.mu}\`.`;
      case "unlock": return `${who} lets go of \`${e.mu}\`.`;
      case "block": return e.wait.kind === "wg" ? "`main` waits for both of them." : params.version === "broken" ? `${who} wants \`${e.wait.on[0]}\`, but the other one has it. It waits, and it keeps the lock it already holds.` : `${who} wants \`${e.wait.on[0]}\` first as well, so it waits here with empty hands.`;
      case "print": return `${who} has both locks and does its work.`;
      case "end": return `${who} is finished.`;
      case "deadlock": return "Follow the red line. `g1` waits for `g2`, and `g2` waits for `g1`. `main` is stuck behind them.";
      case "exit": return params.version === "broken" ? "This run worked, because `g1` was done before `g2` began. The bug is still there." : undefined;
    }
  },
};

export const leak: Scenario = {
  id: "leak",
  title: "The goroutine nobody waits for",
  explains: ["send"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Leaks" }, { value: "fixed", label: "Fixed" }] }],
  plan: first("main"),
  build: ({ version }) => go(`
func main() {
	answers := make(chan string${version === "fixed" ? ", 2" : ""})

	go func() { //@fast
		answers <- "fast"
	}()
	go func() { //@slow
		time.Sleep(50 * time.Millisecond)
		answers <- "slow"
	}()

	fmt.Println(<-answers)
	time.Sleep(100 * time.Millisecond)
	fmt.Println("serving requests")
}`),
  question: ({ version }) => (version === "broken" ? {
    id: "slow-send", after: (e) => e.type === "print" && e.text === "fast",
    ask: "`main` asked two goroutines and took the first answer. It won’t receive again. What happens to `slow`?",
    options: [
      { text: "It’s stopped, since nobody needs it", why: "Go never stops a goroutine for you. It ends when its function returns, or when the program does." },
      { text: "Its send fails and it returns", why: "A send doesn’t fail because nobody is there. It waits." },
      { text: "It waits forever", why: "Its send needs a receiver, and none is coming. `main` keeps running, so there’s no deadlock message either.", correct: true },
    ],
  } : undefined),
  say: ({ event: e, params, snap }) => {
    const broken = params.version === "broken";
    switch (e.type) {
      case "make": return broken ? "`main` makes a channel for the answers, with no buffer." : "This time the channel has room for both answers.";
      case "spawn": return e.child === 1 ? "`main` asks two goroutines the same thing. This is the fast one." : "This is the slow one.";
      case "block": return e.wait.kind === "recv" ? "`main` waits for whichever answer comes first." : e.wait.kind === "send" ? "`slow` has its answer, but nobody will ever receive it. It’s stuck here for as long as the program runs." : e.g ? "`slow` needs 50 ms." : "`main` has its answer and goes on with other work.";
      case "print": return e.text === "fast" ? "`main` prints the first answer." : broken ? "The program looks healthy. But `slow` is still in memory, and each request like this one would leave another behind." : "Everything works, and nothing was left behind.";
      case "put": return "`slow` leaves its answer in the buffer. Nobody will read it, but nobody has to wait either.";
      case "tick": return `${snap.now} ms have passed.`;
      case "end": return snap.goroutines[e.g].name === "slow" ? "`slow` returns, and Go can clean it up." : "`fast` is finished.";
      case "exit": return e.stopped.length ? "`slow` only goes away now, because the whole program ends." : undefined;
    }
  },
};
