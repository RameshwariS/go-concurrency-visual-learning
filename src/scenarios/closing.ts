import { go } from "@/sim";
import { first, turns } from "./plans";
import type { Scenario } from "./types";

export const closing: Scenario = {
  id: "closing",
  title: "Saying there is no more",
  explains: ["close", "zero"],
  controls: [{ id: "buffer", legend: "Buffer size", options: [{ value: "0", label: "0" }, { value: "2", label: "2" }] }],
  build: ({ buffer }) => go(`
func main() {
	ch := make(chan string${buffer === "0" ? "" : ", 2"})

	go func() { //@sender
		ch <- "one"
		ch <- "two"
		close(ch)
	}()

	for s := range ch {
		fmt.Println(s)
	}
	fmt.Println("no more")
}`),
  plan: (ready, now) => (now.world.channels.ch?.cap ? first("sender") : turns())(ready, now),
  question: ({ buffer }) => ({
    id: `after-close-${buffer}`, after: "close",
    ask: buffer === "0" ? "The channel is closed and nothing is left in it. What does the `range` loop do?" : "The channel is closed, but “one” and “two” are still in the buffer. What happens to them?",
    options: buffer === "0" ? [
      { text: "It ends", why: "`range` keeps receiving until the channel is closed and empty. Then the loop is over.", correct: true },
      { text: "It waits for another value", why: "It would, if the channel were still open. Closing it says that no more values will come." },
      { text: "It panics", why: "Receiving from a closed channel is always allowed. Only sending to one panics." },
    ] : [
      { text: "They are lost", why: "Closing a channel doesn’t empty it." },
      { text: "`main` still gets both", why: "Values already in the buffer can be received after the close. The loop ends once they are gone.", correct: true },
      { text: "`main` panics", why: "Receiving from a closed channel is always allowed. Only sending to one panics." },
    ],
  }),
  say: ({ event: e, snap }) => {
    switch (e.type) {
      case "spawn": return "`main` starts the sender, which has two values to send.";
      case "block": return e.g ? `The sender waits to hand over “${snap.goroutines[1].hand?.value}”.` : "`range` waits for a value.";
      case "close": return snap.channels.ch.buffer.length ? "The sender closes the channel. That means “I won’t send any more”. The two values stay where they are." : "The sender closes the channel. That means “I won’t send any more”.";
      case "zero": return "The channel is closed and empty, so `range` ends.";
      case "print": return e.text === "no more" ? "`main` goes on with the line after the loop." : `The loop runs once with “${e.text}”.`;
      case "take": return `\`range\` takes “${e.token.value}”, although the channel is already closed.`;
      case "end": return "The sender is finished.";
    }
  },
};

export const commaOk: Scenario = {
  id: "comma-ok",
  title: "What a closed channel gives you",
  explains: ["zero"],
  controls: [],
  plan: first("main"),
  build: () => go(`
func main() {
	ch := make(chan int, 1)
	ch <- 7
	close(ch)

	for range 2 {
		v, ok := <-ch
		fmt.Println(v, ok)
	}
}`),
  question: () => ({
    id: "second-receive", after: (e) => e.type === "print",
    ask: "The channel is closed and now it’s empty as well. What does the second receive give?",
    options: [
      { text: "7 again", why: "Each value is received once, and 7 is gone." },
      { text: "0 and false", why: "A closed, empty channel gives the zero value right away. `ok` is false, so you can tell it apart from a real 0.", correct: true },
      { text: "Nothing, it waits forever", why: "That is what an open channel does. A closed one never makes a receiver wait." },
    ],
  }),
  say: ({ event: e }) => {
    switch (e.type) {
      case "put": return "7 goes into the buffer.";
      case "close": return "`main` closes the channel with 7 still in it.";
      case "take": return "The first receive gets 7. `ok` is true, because somebody really sent this value.";
      case "zero": return "The second receive gets 0, the zero value for `int`. `ok` is false, because nobody sent it.";
    }
  },
};

export const badClose: Scenario = {
  id: "bad-close",
  title: "Who closes, and when",
  controls: [{ id: "version", legend: "Version", options: [{ value: "never", label: "Never closed" }, { value: "early", label: "Too early" }, { value: "fixed", label: "Fixed" }] }],
  plan: turns(),
  build: ({ version }) => go(version === "early" ? `
func main() {
	ch := make(chan string)

	go func() { //@sender
		ch <- "one"
		ch <- "two"
	}()

	fmt.Println(<-ch)
	close(ch)
	time.Sleep(50 * time.Millisecond)
}` : `
func main() {
	ch := make(chan string)

	go func() { //@sender
		ch <- "one"
		ch <- "two"${version === "fixed" ? "\n\t\tclose(ch)" : ""}
	}()

	for s := range ch {
		fmt.Println(s)
	}
}`),
  question: ({ version }) => (version === "never" ? {
    id: "never-closed", after: (e) => e.type === "end",
    ask: "The sender has sent both values and returned, but it never closed the channel. What does `range` do next?",
    options: [
      { text: "Ends, since the sender is gone", why: "The channel doesn’t know who might still send. Only `close` ends the loop." },
      { text: "Waits, and the program crashes", why: "`range` waits for a third value. Nobody is left to send one, so this is a deadlock.", correct: true },
      { text: "Prints an empty string", why: "You get the zero value from a closed channel. This one is still open." },
    ],
  } : version === "early" ? {
    id: "closed-early", after: "print",
    ask: "`main` has what it needs and is about to close the channel. The sender still has “two” to send. What happens?",
    options: [
      { text: "“two” is dropped", why: "A send never quietly drops a value." },
      { text: "The sender waits forever", why: "Closing wakes up a waiting sender, but not in a good way." },
      { text: "The program panics", why: "Sending on a closed channel panics, and a panic takes down the whole program.", correct: true },
    ],
  } : undefined),
  say: ({ event: e, params, snap }) => {
    switch (e.type) {
      case "spawn": return "`main` starts the sender, which has two values to send.";
      case "block": return e.wait.kind === "sleep" ? "`main` pauses for a moment." : e.g ? `The sender waits to hand over “${snap.goroutines[1].hand?.value}”.` : snap.goroutines[1].status === "done" ? "`range` asks for another value, but the sender has already returned." : "`main` waits for a value.";
      case "close": return params.version === "early" ? "`main` closes the channel while the sender still wants to use it." : "The sender closes the channel after its last value. It’s the only one who knows that was the last.";
      case "panic": return "The sender’s send lands on a closed channel. It panics, and the whole program goes down with it.";
      case "zero": return "The channel is closed and empty, so the loop ends.";
      case "end": return params.version === "never" ? "The sender returns without closing the channel." : "The sender is finished.";
      case "deadlock": return "`main` waits for a value that nobody will ever send. Go stops the program.";
      case "print": return `\`main\` prints “${e.text}”.`;
    }
  },
};
