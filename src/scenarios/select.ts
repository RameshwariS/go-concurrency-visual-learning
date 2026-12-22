import { go } from "@/sim";
import { first } from "./plans";
import type { Scenario } from "./types";

export const either: Scenario = {
  id: "either",
  explains: ["wait.select"],
  meets: true,
  title: "Waiting on two channels",
  controls: [],
  runs: {
    legend: "Who sends first",
    options: [{ key: "b", label: "w2, on b", plan: first("main", "w2", "w1") }, { key: "a", label: "w1, on a", plan: first("main", "w1", "w2") }],
  },
  build: () => go(`
func main() {
	a, b := make(chan string), make(chan string)

	go func() { //@w1
		a <- "from a"
	}()
	go func() { //@w2
		b <- "from b"
	}()

	for range 2 {
		select {
		case msg := <-a:
			fmt.Println(msg)
		case msg := <-b:
			fmt.Println(msg)
		}
	}
}`),
  question: () => ({
    id: "select-waits", after: (e) => e.type === "spawn" && e.child === 2,
    ask: "`main` is about to reach the `select`, and nobody has sent anything yet. What will `main` wait for?",
    options: [
      { text: "A value on a, since it’s listed first", why: "The order of the cases doesn’t matter." },
      { text: "A value on both channels", why: "One is enough. `select` runs a single case." },
      { text: "Whichever sends first", why: "`select` waits on every case at once and takes the first one that is ready.", correct: true },
    ],
  }),
  say: ({ event: e, snap, name }) => {
    switch (e.type) {
      case "make": return `\`main\` makes the channel \`${e.ch}\`.`;
      case "spawn": return `\`main\` starts \`${name(e.child)}\`, which will send on \`${e.child === 1 ? "a" : "b"}\`.`;
      case "block": return e.g ? undefined : snap.output.length ? "Back at the `select`, `main` waits on both channels again." : "Neither channel has a value, so `main` waits on both at the same time.";
      case "meet": return `\`${name(e.from)}\` sends on \`${e.ch}\`. That case is ready now, so \`select\` picks it.`;
      case "pass": return `“${e.token.value}” crosses, and \`main\` stops waiting on the other channel.`;
      case "print": return "`main` runs the code under that case.";
      case "end": return `\`${name(e.g)}\` is finished.`;
    }
  },
};

export const tie: Scenario = {
  id: "tie",
  title: "When both are ready",
  controls: [],
  runs: {
    legend: "Valid runs",
    options: [{ key: "b", label: "Takes b", plan: first("main"), pickCase: (r) => r.at(-1)! }, { key: "a", label: "Takes a", plan: first("main") }],
  },
  build: () => go(`
func main() {
	a := make(chan string, 1)
	b := make(chan string, 1)
	a <- "from a"
	b <- "from b"

	select {
	case msg := <-a:
		fmt.Println(msg)
	case msg := <-b:
		fmt.Println(msg)
	}
}`),
  question: () => ({
    id: "both-ready", after: (e, s) => e.type === "put" && s.channels.b?.buffer.length === 1,
    ask: "Both channels have a value waiting. Which case does `select` run?",
    options: [
      { text: "a, because it comes first", why: "This isn’t a `switch`. The order of the cases gives no priority." },
      { text: "Both, one after the other", why: "Each `select` runs one case. The other value stays in its channel." },
      { text: "Either one, at random", why: "When several cases are ready, Go picks one at random, so that no channel is always ignored.", correct: true },
    ],
  }),
  say: ({ event: e }) => {
    switch (e.type) {
      case "put": return `“${e.token.value}” goes into the buffer of \`${e.ch}\`.`;
      case "take": return `Both cases were ready. This time \`select\` took \`${e.ch}\`.`;
      case "exit": return "The program ends. The other value was never received, and that’s allowed.";
    }
  },
};

export const timeout: Scenario = {
  id: "timeout",
  title: "Giving up after a while",
  explains: ["tick"],
  controls: [{ id: "work", legend: "The work takes", options: [{ value: "80", label: "80 ms" }, { value: "20", label: "20 ms" }] }],
  plan: first("main"),
  build: ({ work }) => go(`
func main() {
	result := make(chan string)

	go func() { //@worker
		time.Sleep(${work} * time.Millisecond)
		result <- "done"
	}()

	select {
	case r := <-result:
		fmt.Println(r)
	case <-time.After(50 * time.Millisecond):
		fmt.Println("too slow")
	}
}`),
  question: ({ work }) => ({
    id: `timeout-${work}`, after: (e) => e.type === "block" && e.g === 1,
    ask: `\`main\` waits for a result or for 50 ms to pass. The work takes ${work} ms. What gets printed?`,
    options: [
      { text: "done", why: work === "20" ? "The result is there at 20 ms, well before the timer." : "The result would arrive at 80 ms. The timer goes off at 50.", correct: work === "20" },
      { text: "too slow", why: work === "80" ? "The timer’s case is ready first, so `main` stops waiting for the result." : "The timer would go off at 50 ms, but the result is there at 20.", correct: work === "80" },
      { text: "Both", why: "A `select` runs one case and is finished." },
    ],
  }),
  say: ({ event: e, params }) => {
    switch (e.type) {
      case "spawn": return `\`main\` starts a worker. Its work takes ${params.work} ms.`;
      case "block": return e.g ? (e.wait.kind === "sleep" ? "The worker is busy." : "The worker wants to hand over its result, but nobody is receiving.") : "`time.After` gives `main` a channel that gets a value after 50 ms. `select` waits on that and on the result.";
      case "tick": return e.ch.length ? "50 ms have passed and the timer fires. `main` takes that case and stops waiting for the result." : `${e.now} ms have passed, and the worker has its result.`;
      case "print": return e.text === "done" ? "The result came in time." : "`main` gives up and moves on.";
      case "exit": return e.stopped.length && params.work === "80" ? "The program ends here. In a longer program the worker would still be around, waiting to send." : undefined;
    }
  },
};

export const deafBreak: Scenario = {
  id: "deaf-break",
  title: "The break that doesn’t break",
  explains: ["zero"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  plan: first("main"),
  build: ({ version }) => go(version === "broken" ? `
func main() {
	stop := make(chan bool)

	go func() { //@worker
		close(stop)
	}()

	for {
		select {
		case <-stop:
			fmt.Println("stopping")
			break
		}
	}
}` : `
func main() {
	stop := make(chan bool)

	go func() { //@worker
		close(stop)
	}()

loop:
	for {
		select {
		case <-stop:
			fmt.Println("stopping")
			break loop
		}
	}
}`, version === "broken" ? 15 : undefined),
  question: ({ version }) => (version === "broken" ? {
    id: "break-what", after: "print",
    ask: "`main` got the stop signal and is about to run `break`. Where does it go next?",
    options: [
      { text: "Out of the loop, so the program ends", why: "It looks that way, but `break` leaves the innermost `for`, `switch` or `select`. Here that’s the `select`." },
      { text: "Around the loop again", why: "`break` only leaves the `select`. The `for` loop carries on.", correct: true },
      { text: "Back to waiting", why: "It does go around again, but a closed channel is always ready, so there is no waiting either." },
    ],
  } : undefined),
  say: ({ event: e, params, snap }) => {
    switch (e.type) {
      case "spawn": return "`main` starts a worker that will tell it to stop.";
      case "block": return "`main` waits for the signal.";
      case "close": return "The worker closes `stop`. Everyone who receives from it will know.";
      case "zero": return snap.output.length ? "The `for` loop goes around again. `stop` is still closed, so its case is ready at once." : "`main` receives from the closed channel, so it has its signal.";
      case "print": return params.version === "fixed" ? "`main` prints, and then `break loop` leaves the loop named `loop`." : snap.output.length > 1 ? "It prints again, and `break` leaves the `select` again." : "`main` prints, and then `break` leaves the `select`.";
      case "end": return "The worker is finished.";
      case "running": return "This never ends. In a real program it would use a whole CPU core, so the simulation stops here.";
      case "exit": return "The loop is over, so `main` returns.";
    }
  },
};
