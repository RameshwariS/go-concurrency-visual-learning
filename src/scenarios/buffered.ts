import { go } from "@/sim";
import { count } from "@/player/narrate";
import { first, turns } from "./plans";
import type { Scenario } from "./types";

export const buffer: Scenario = {
  id: "buffer",
  title: "Room for a few values",
  explains: ["make.buffer", "put", "send.full", "receive"],
  controls: [{ id: "size", legend: "Buffer size", start: "2", options: ["1", "2", "3"].map((v) => ({ value: v, label: v })) }],
  runs: {
    legend: "Who is faster",
    options: [{ key: "sender", label: "Sender", plan: first("sender") }, { key: "receiver", label: "Receiver", plan: first("main") }],
  },
  build: ({ size }) => go(`
func main() {
	ch := make(chan int, ${size})

	go func() { //@sender
		for i := range 3 {
			ch <- i + 1
		}
	}()

	for range 3 {
		fmt.Println(<-ch)
	}
}`),
  question: ({ size }, run) => (run === "sender" && size !== "3" ? {
    id: "buffer-full", after: (e, s) => e.type === "put" && s.channels.ch.buffer.length === Number(size),
    ask: `The buffer is full, and the sender has another value to send. What happens now?`,
    options: [
      { text: "The oldest value is thrown out", why: "A channel never drops a value to make room." },
      { text: "The sender waits for a free slot", why: "A buffered channel only blocks a sender when it is full, and now it is.", correct: true },
      { text: "The buffer grows", why: "The size is fixed when you call `make`. It never changes." },
    ],
  } : undefined),
  say: ({ event: e, snap, params }) => {
    const ch = snap.channels.ch;
    switch (e.type) {
      case "make": return `\`main\` makes a channel with room for ${count(Number(params.size), "value")}.`;
      case "spawn": return "`main` starts the sender.";
      case "put": return e.woke ? `The sender was waiting for this slot. ${e.token.value} goes in, and the sender can go on.` : `There is a free slot, so the sender leaves ${e.token.value} there and carries on right away.`;
      case "take": return `\`main\` takes ${e.token.value}, the value that has waited longest. That frees a slot.`;
      case "block": return e.g ? `The buffer is full, so the sender has to wait with ${snap.goroutines[1].hand?.value}.` : "The buffer is empty, so `main` waits for a value.";
      case "pass": return `\`main\` was already waiting, so ${e.token.value} goes straight across and skips the buffer.`;
      case "print": return ch.buffer.length ? `\`main\` prints ${e.text}. ${ch.buffer.length === 1 ? "One value is" : "Two values are"} still waiting in the buffer.` : `\`main\` prints ${e.text}.`;
      case "end": return ch.buffer.length ? "The sender is finished. What it left in the channel stays there until someone takes it." : "The sender is finished.";
    }
  },
};

export const overflow: Scenario = {
  id: "overflow",
  title: "One value too many",
  explains: ["send.full"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  plan: turns(),
  notes: ({ version }) => (version === "broken" ? { empty: "No other goroutine to receive", cycle: ["The receives come later,", "and main can’t get to them."] } : {}),
  build: ({ version }) => go(version === "broken" ? `
func main() {
	ch := make(chan string, 1)

	ch <- "first"
	ch <- "second"

	fmt.Println(<-ch)
	fmt.Println(<-ch)
}` : `
func main() {
	ch := make(chan string, 1)

	go func() { //@sender
		ch <- "first"
		ch <- "second"
	}()

	fmt.Println(<-ch)
	fmt.Println(<-ch)
}`),
  question: ({ version }) => (version === "broken" ? {
    id: "second-send", after: "put",
    ask: "The first send worked without a receiver. What happens at the second one?",
    options: [
      { text: "It works too", why: "There was one slot, and “first” is in it." },
      { text: "`main` gets stuck", why: "The buffer is full and the only receives are further down, where `main` can’t get to.", correct: true },
      { text: "It replaces “first”", why: "A send never overwrites a value that is waiting." },
    ],
  } : undefined),
  say: ({ event: e, params }) => {
    if (params.version === "fixed") {
      if (e.type === "spawn") return "The sends get a goroutine of their own, so a full buffer only holds up the sender.";
      return undefined;
    }
    switch (e.type) {
      case "make": return "`main` makes a channel with room for one value.";
      case "put": return "“first” fits in the buffer, so the send finishes even though nobody is receiving.";
      case "block": return "The buffer is full. `main` waits for someone to take a value.";
      case "deadlock": return "Only `main` could take one, and `main` is the one waiting. Go stops the program.";
    }
  },
};
