import { go, type Trail } from "@/sim";
import { first } from "./plans";
import type { Question, Scenario } from "./types";

/** The goroutine that gets to the channel first either waits there or fills the buffer. */
const firstToArrive = (t: Trail) => {
  const e = t.events.find((e) => e.type === "block" || e.type === "put");
  return e && "g" in e ? t.world.goroutines[e.g].name : "";
};

/** The program behind the two gophers of the first page. A test checks that they do what it does. */
export const carrotProgram = (alone = false) => `
func main() {
	ch := make(chan string)
${alone ? "" : `
	go func() { // worker
		ch <- "carrot"
	}()
`}
	v := <-ch
	fmt.Println("got a", v)
}`;

export const carrot: Scenario = {
  id: "carrot",
  title: "One carrot, two goroutines",
  controls: [],
  meets: true,
  build: () => go(carrotProgram()),
  plan: first("main"),
  question: () => ({
    id: "carrot-first", after: "spawn",
    ask: "`main` is about to run `v := <-ch`, but the worker hasn’t sent the carrot yet. What will `main` do?",
    options: [
      { text: "Go on without a carrot", why: "It can’t. A receive on an open channel always waits until it gets a value." },
      { text: "Wait until it gets one", why: "The channel is empty, so `main` sleeps until the worker sends something.", correct: true },
      { text: "Stop with an error", why: "Not yet. The worker can still run, so the carrot can still come." },
    ],
  }),
};

export const handoff: Scenario = {
  id: "handoff",
  explains: ["make", "make.buffer", "send", "receive", "pass"],
  meets: true,
  title: "The handoff",
  controls: [{ id: "buffer", legend: "Buffer size", options: [{ value: "0", label: "0" }, { value: "1", label: "1" }] }],
  runs: { legend: "Who gets there first", key: firstToArrive, options: [{ key: "main", label: "main" }, { key: "worker", label: "worker" }] },

  build: ({ buffer }) => ({
    source: `
func main() { //@start
	ch := make(chan int${buffer === "0" ? "" : `, ${buffer}`}) //@make

	go func() { //@go
		n := 6 * 7 //@calc
		ch <- n //@send
	}() //@done

	v := <-ch //@recv
	fmt.Println("got", v) //@print
} //@exit`,
    start: "start",
    end: "exit",
    main: [
      { do: "make", ch: "ch", cap: Number(buffer), at: "make" },
      { do: "go", name: "worker", at: "go", end: "done", body: [
        { do: "let", name: "n", value: 42, at: "calc" },
        { do: "send", ch: "ch", value: (e) => e.n, at: "send" },
      ] },
      { do: "recv", ch: "ch", into: "v", at: "recv" },
      { do: "print", value: (e) => `got ${e.v}`, at: "print" },
    ],
  }),

  scene: () => ({
    lanes: [
      { goroutine: "main", color: 0, row: 0, stations: [
        { at: "start", x: 0.09 }, { at: "make", x: 0.2, text: "make" }, { at: "go", x: 0.32, text: "go" },
        { at: "recv", x: 0.6, text: "<-ch" }, { at: "print", x: 0.77, text: "Println" }, { at: "exit", x: 0.93, text: "exit" },
      ] },
      { goroutine: "worker", color: 1, row: 1, from: { goroutine: "main", at: "go" }, stations: [
        { at: "calc", x: 0.43, text: "6 * 7" }, { at: "send", x: 0.6, text: "ch <-" }, { at: "done", x: 0.8, text: "return" },
      ] },
    ],
    things: [{ kind: "chan", name: "ch", x: 0.6, gap: 0 }],
  }),

  question: ({ buffer }, first): Question => {
    if (first === "main") return {
      id: "receive-first", after: "spawn",
      ask: "`main` is about to run `v := <-ch`, and nothing has been sent yet. What will `main` do?",
      options: [
        { text: "Read 0 and carry on", why: "Not this time. A receive gives the zero value only once a channel is closed, and this one is open." },
        { text: "Stop and wait for a value", why: "The channel is empty, so a receive has to wait.", correct: true },
        { text: "Crash with a deadlock", why: "Not yet. A deadlock needs every goroutine to be stuck, and the worker can still run." },
      ],
    };
    const ask = "The worker is about to run `ch <- n`, and `main` isn’t receiving yet. What will the worker do?";
    const drop = { text: "Drop the value and carry on", why: "A plain send never drops a value. It either finishes or waits." };
    return buffer === "0"
      ? { id: "send-first", after: "spawn", ask, options: [
          { text: "Leave 42 in the channel", why: "Not with this channel. It has no buffer, so there is nowhere to leave a value." },
          { text: "Stop and wait for a receiver", why: "With no buffer, a send can’t finish until someone receives.", correct: true },
          drop,
        ] }
      : { id: "send-buffered", after: "spawn", ask, options: [
          { text: "Leave 42 in the channel", why: "The buffer has a free slot, so the send finishes right away.", correct: true },
          { text: "Stop and wait for a receiver", why: "That is what happens with no buffer. This channel has one free slot." },
          drop,
        ] };
  },

  say: ({ event: e, snap, params }) => {
    const main = snap.goroutines[0];
    switch (e.type) {
      case "make": return e.cap
        ? "`main` makes a channel with room for one value."
        : "`main` makes a channel with no buffer. It can pass a value along, but it has nowhere to keep one.";
      case "spawn": return "The `go` statement starts a second goroutine. From here, Go may run either one first.";
      case "block": return e.g === 0
        ? "`main` reaches `<-ch` first. No value is there, so `main` stops and waits."
        : "The worker reaches `ch <- n` first. Nobody is receiving and there is no buffer, so it stops, still holding 42.";
      case "let": return main.status === "blocked"
        ? "The worker works out 42. `main` is parked, using no CPU while it waits."
        : "The worker gets going first and works out 42.";
      case "meet": return e.g === 0
        ? "`main` reaches `<-ch`. The worker is already waiting, so the two can meet."
        : "The worker reaches `ch <- n`. A receiver is already waiting, so the send can go ahead.";
      case "pass": return params.buffer === "0"
        ? "42 passes straight from the worker to `main`. The channel never stored it."
        : "42 goes straight to `main`, because `main` was already waiting. The buffer stays empty.";
      case "put": return "The buffer has a free slot, so the worker leaves 42 there without waiting for anyone.";
      case "take": return "`main` reaches `<-ch`, finds 42 there and takes it. Nobody had to wait in this run.";
      case "end": return main.vars.v === undefined
        ? "The worker finishes. Its value stays in the channel."
        : snap.output.length ? "The worker finishes too."
        : "The worker has nothing left to do, so it finishes. `main` now has 42 in `v`.";
      case "print": return "`main` prints the value.";
    }
  },
};

export const promise: Scenario = {
  id: "promise",
  explains: ["send"],
  meets: true,
  title: "Handed over, but not finished",
  controls: [],
  runs: {
    legend: "Valid runs",
    key: (t) => t.world.output.join("\n"),
    options: [{ key: "", label: "Prints nothing" }, { key: "got ping", label: "Prints it" }],
  },
  build: () => ({
    source: `
func main() { //@start
	ch := make(chan string) //@make

	go func() { //@go
		msg := <-ch //@recv
		fmt.Println("got", msg) //@print
	}() //@done

	ch <- "ping" //@send
} //@exit`,
    start: "start",
    end: "exit",
    main: [
      { do: "make", ch: "ch", zero: "", at: "make" },
      { do: "go", name: "worker", at: "go", end: "done", body: [
        { do: "recv", ch: "ch", into: "msg", at: "recv" },
        { do: "print", value: (e) => `got ${e.msg}`, at: "print" },
      ] },
      { do: "send", ch: "ch", value: "ping", at: "send" },
    ],
  }),
  scene: () => ({
    lanes: [
      { goroutine: "main", color: 0, row: 0, stations: [
        { at: "start", x: 0.09 }, { at: "make", x: 0.2, text: "make" }, { at: "go", x: 0.32, text: "go" },
        { at: "send", x: 0.52, text: "ch <-" }, { at: "exit", x: 0.76, text: "exit" },
      ] },
      { goroutine: "worker", color: 1, row: 1, from: { goroutine: "main", at: "go" }, stations: [
        { at: "recv", x: 0.52, text: "<-ch" }, { at: "print", x: 0.72, text: "Println" }, { at: "done", x: 0.9, text: "return" },
      ] },
    ],
    things: [{ kind: "chan", name: "ch", x: 0.52, gap: 0 }],
  }),
  question: () => ({
    id: "after-pass", after: "pass",
    ask: "The worker has the message now, and `main` has nothing left to do. What will this program print?",
    options: [
      { text: "Always “got ping”", why: "The send only waits for the receive. Nothing makes `main` wait for the print." },
      { text: "“got ping” or nothing", why: "Both goroutines can run now. If `main` returns first, the program ends before the worker prints.", correct: true },
      { text: "Never anything", why: "It can print. If the worker gets to `Println` before `main` returns, the line comes out." },
    ],
  }),
  say: ({ event: e, snap }) => {
    switch (e.type) {
      case "block": return e.g === 0
        ? "`main` reaches `ch <- \"ping\"`. Nobody is receiving yet, so `main` waits."
        : "The worker reaches `<-ch` first and waits for a message.";
      case "meet": return e.g === 0
        ? "`main` reaches its send. The worker is already waiting."
        : "The worker reaches `<-ch`. `main` is already waiting to send.";
      case "pass": return "The message crosses, so the send is finished. Both goroutines can run, and Go doesn’t say which goes next.";
      case "print": return "The worker gets there in time and prints the message.";
      case "end": return "The worker finishes. Its work got done.";
      case "exit": return snap.output.length
        ? "`main` returns, and the program ends."
        : "`main` returns first, which ends the program. The worker is stopped with the message still in its hand.";
    }
  },
};

export const mistake: Scenario = {
  id: "mistake",
  explains: ["send", "deadlock"],
  meets: true,
  title: "Sending to yourself",
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  build: ({ version }) => version === "broken"
    ? {
        source: `
func main() { //@start
	ch := make(chan int) //@make

	ch <- 42 //@send

	fmt.Println(<-ch) //@recv,print
} //@exit`,
        start: "start",
        end: "exit",
        main: [
          { do: "make", ch: "ch", at: "make" },
          { do: "send", ch: "ch", value: 42, at: "send" },
          { do: "recv", ch: "ch", into: "v", at: "recv" },
          { do: "print", value: (e) => e.v, at: "print" },
        ],
      }
    : {
        source: `
func main() { //@start
	ch := make(chan int) //@make

	go func() { //@go
		ch <- 42 //@send
	}() //@done

	fmt.Println(<-ch) //@recv,print
} //@exit`,
        start: "start",
        end: "exit",
        main: [
          { do: "make", ch: "ch", at: "make" },
          { do: "go", name: "worker", at: "go", end: "done", body: [{ do: "send", ch: "ch", value: 42, at: "send" }] },
          { do: "recv", ch: "ch", into: "v", at: "recv" },
          { do: "print", value: (e) => e.v, at: "print" },
        ],
      },
  scene: ({ version }) => version === "broken"
    ? {
        lanes: [{ goroutine: "main", color: 0, row: 0, stations: [
          { at: "start", x: 0.09 }, { at: "make", x: 0.2, text: "make" }, { at: "send", x: 0.42, text: "ch <-" },
          { at: "recv", x: 0.72, text: "<-ch" }, { at: "print", x: 0.72 }, { at: "exit", x: 0.93, text: "exit" },
        ] }],
        things: [{ kind: "chan", name: "ch", x: 0.42, gap: 0, label: "left" }],
        empty: "No other goroutine to receive",
        cycle: ["The only receive is further along,", "and main can’t get to it."],
      }
    : {
        lanes: [
          { goroutine: "main", color: 0, row: 0, stations: [
            { at: "start", x: 0.09 }, { at: "make", x: 0.2, text: "make" }, { at: "go", x: 0.32, text: "go" },
            { at: "recv", x: 0.58, text: "<-ch" }, { at: "print", x: 0.76, text: "Println" }, { at: "exit", x: 0.93, text: "exit" },
          ] },
          { goroutine: "worker", color: 1, row: 1, from: { goroutine: "main", at: "go" }, stations: [
            { at: "send", x: 0.58, text: "ch <-" }, { at: "done", x: 0.78, text: "return" },
          ] },
        ],
        things: [{ kind: "chan", name: "ch", x: 0.58, gap: 0 }],
      },
  question: ({ version }) => version === "broken"
    ? {
        id: "self-send", after: "make",
        ask: "The send comes first and the receive is right below it. What happens when this runs?",
        options: [
          { text: "It prints 42", why: "It looks that way, but the receive is on a later line. `main` has to finish the send before it can get there." },
          { text: "It prints 0", why: "The receive never runs, so nothing is printed at all." },
          { text: "It crashes", why: "`main` waits at the send for a receiver, and the only receiver is `main`, two lines further down.", correct: true },
        ],
      }
    : undefined,
  say: ({ event: e, params }) => {
    if (params.version === "broken") switch (e.type) {
      case "make": return "`main` makes a channel with no buffer.";
      case "block": return "`main` reaches `ch <- 42` and waits for another goroutine to receive.";
      case "deadlock": return "No other goroutine exists, so nobody will ever receive.";
    }
    else switch (e.type) {
      case "spawn": return "Now the send has a goroutine of its own, so it can wait without holding up `main`.";
      case "block": return "`main` goes straight to the receive and waits for a sender.";
      case "meet": return "The worker reaches `ch <- 42`. This time somebody is there to take it.";
      case "pass": return "42 crosses to `main`, and both of them can carry on.";
      case "end": return "The worker finishes.";
    }
  },
};
