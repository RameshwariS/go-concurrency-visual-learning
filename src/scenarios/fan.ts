import { go, type Plan } from "@/sim";
import { first, script, turns } from "./plans";
import type { Scenario } from "./types";

/** Both workers pick up a number before either sends. Then the one with the lowest number goes first, or the one with the highest. */
const handIn = (pick: "lowest" | "highest"): Plan => (ready, now) => {
  const held = (name: string) => Number(now.world.goroutines.find((g) => g.name === name)?.hand?.value ?? 0);
  const workers = ready.filter((n) => /^w\d/.test(n)).sort((a, b) => held(a) - held(b));
  const idle = workers.find((n) => !held(n));
  return first("main", "closer", "gen")(ready, now) ?? idle ?? workers.at(pick === "lowest" ? 0 : -1);
};

export const fan: Scenario = {
  id: "fan",
  title: "Split the work, merge the results",
  explains: ["wait.wg"],
  controls: [],
  runs: {
    legend: "Some valid runs",
    options: [
      { key: "swap", label: "Out of order", plan: handIn("highest") },
      { key: "order", label: "In order", plan: handIn("lowest") },
    ],
  },
  build: () => go(`
func main() {
	in, out := make(chan int), make(chan int)
	var wg sync.WaitGroup

	for range 2 {
		wg.Go(func() { //@w#
			for n := range in {
				out <- n * 10
			}
		})
	}
	go func() { //@closer
		wg.Wait()
		close(out)
	}()
	go func() { //@gen
		for i := range 3 {
			in <- i + 1
		}
		close(in)
	}()

	for v := range out {
		fmt.Println(v)
	}
}`),
  question: (_, run) => (run === "swap" ? {
    id: "fan-order", after: (e) => e.type === "pass" && e.ch === "in" && e.token.value === 2,
    ask: "Each worker has one number. In which order will the results come out?",
    options: [
      { text: "10, then 20", why: "That can happen, but nothing makes `main` receive them in the order they went in." },
      { text: "Whichever worker sends first", why: "Once the work is split up, the order is gone. If you need it, send the position along with each value.", correct: true },
      { text: "Both at the same time", why: "A channel passes one value at a time." },
    ],
  } : undefined),
  say: ({ event: e, name, snap }) => {
    const who = "g" in e ? `\`${name(e.g)}\`` : "";
    switch (e.type) {
      case "make": return e.ch === "in" ? "Both workers will receive from `in`. That’s the fan-out." : "Both workers will send on `out`. That’s the fan-in.";
      case "spawn": return name(e.child) === "closer" ? "The closer will close `out` once every worker is done." : name(e.child) === "gen" ? "`gen` sends the numbers." : `\`main\` starts \`${name(e.child)}\`.`;
      case "block": return e.wait.kind === "wg" ? "The closer waits for the workers." : e.wait.kind === "send" ? (e.wait.on[0] === "in" ? `\`gen\` has ${snap.goroutines[e.g].hand?.value} ready, but no worker is free.` : `${who} waits to hand in ${snap.goroutines[e.g].hand?.value}.`) : e.g ? `${who} waits for a number.` : "`main` waits for a result from either worker.";
      case "pass": return e.ch === "in" ? `${e.token.value} goes to \`${name(e.to)}\`. Each number goes to one worker only.` : `${e.token.value} comes back from \`${name(e.from)}\`.`;
      case "close": return e.ch === "in" ? "`gen` is out of numbers, so it closes `in`. Both workers will notice." : "Nobody can send any more, so the closer closes `out`.";
      case "zero": return e.ch === "in" ? `\`in\` is closed, so the loop of ${who} ends.` : "`out` is closed, so the loop in `main` ends.";
      case "wg.done": return e.count ? `${who} is done. The other worker isn’t yet.` : `${who} is done, and it was the last one.`;
      case "end": return `${who} is finished.`;
      case "print": return `\`main\` prints ${e.text}.`;
    }
  },
};

export const doubleClose: Scenario = {
  id: "double-close",
  title: "Everyone closes the door",
  explains: ["panic"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  runs: {
    legend: "Some valid runs",
    options: [
      { key: "send", label: "Send panics", plan: script("main*2 s1*2", first("s2")), when: (p) => p.version === "broken" },
      { key: "close", label: "Close panics", plan: script("main*2 s1", first("s2", "s1")), when: (p) => p.version === "broken" },
      { key: "quiet", label: "Value lost", plan: first("main", "s1"), when: (p) => p.version === "broken" },
      { key: "fixed", label: "Always both", plan: turns(), when: (p) => p.version === "fixed" },
    ],
  },
  build: ({ version }) => go(version === "broken" ? `
func main() {
	out := make(chan string, 2)

	go func() { //@s1
		out <- "news"
		close(out)
	}()
	go func() { //@s2
		out <- "sports"
		close(out)
	}()

	for s := range out {
		fmt.Println(s)
	}
}` : `
func main() {
	out := make(chan string, 2)
	var wg sync.WaitGroup

	wg.Go(func() { //@s1
		out <- "news"
	})
	wg.Go(func() { //@s2
		out <- "sports"
	})
	go func() { //@closer
		wg.Wait()
		close(out)
	}()

	for s := range out {
		fmt.Println(s)
	}
}`),
  question: ({ version }, run) => (version === "broken" && run === "send" ? {
    id: "shared-close", after: (e) => e.type === "spawn" && e.child === 2,
    ask: "Two senders share `out`, and each one closes it when it’s done. What can happen?",
    options: [
      { text: "The second close does nothing", why: "Closing a closed channel panics." },
      { text: "It works if both send one value", why: "The first close can come before the other sender’s value." },
      { text: "It depends on who is faster", why: "You can get a panic, or a missing value, or with some luck the right output. Here are three ways it goes wrong.", correct: true },
    ],
  } : undefined),
  say: ({ event: e, name, params, snap }) => {
    const who = "g" in e ? `\`${name(e.g)}\`` : "";
    switch (e.type) {
      case "spawn": return name(e.child) === "closer" ? "The closer is the only one that closes `out`." : `\`main\` starts \`${name(e.child)}\`, which has one thing to send.`;
      case "put": return `${who} puts “${e.token.value}” in the buffer.`;
      case "close": return params.version === "fixed" ? "Both senders are done, so the closer closes `out`." : `${who} is done, so it closes \`out\`. It doesn’t know about the other sender.`;
      case "panic": return e.message.startsWith("send") ? `${who} tries to send on the closed channel, and the program panics.` : `${who} closes \`out\` a second time, and the program panics.`;
      case "block": return e.wait.kind === "wg" ? "The closer waits for both senders." : "`main` waits for a value.";
      case "pass": return `\`main\` was already waiting, so “${e.token.value}” goes straight to it from \`${name(e.from)}\`.`;
      case "zero": return "`out` is closed and empty, so the loop ends.";
      case "print": return `\`main\` prints “${e.text}”.`;
      case "end": return `${who} is finished.`;
      case "exit": return params.version === "broken" ? `No panic this time, because \`main\` returned first. “sports” is missing, and there’s no error to tell you.` : snap.output.length === 2 ? "Both values arrived." : undefined;
    }
  },
};
