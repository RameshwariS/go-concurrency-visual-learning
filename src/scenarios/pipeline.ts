import { go } from "@/sim";
import { first, turns } from "./plans";
import type { Scenario } from "./types";

const quoteless = (name: string) => `\`${name}\``;

export const pipeline: Scenario = {
  id: "pipeline",
  title: "Three stages, two channels",
  explains: ["send", "zero"],
  controls: [{ id: "buffer", legend: "Buffer between stages", options: [{ value: "0", label: "None" }, { value: "2", label: "2" }] }],
  plan: first("gen", "square", "main"),
  build: ({ buffer }) => {
    const size = buffer === "0" ? "" : `, ${buffer}`;
    return go(`
func main() {
	nums := make(chan int${size})
	squares := make(chan int${size})

	go func() { //@gen
		for i := range 3 {
			nums <- i + 1
		}
		close(nums)
	}()

	go func() { //@square
		for n := range nums {
			squares <- n * n
		}
		close(squares)
	}()

	for s := range squares {
		fmt.Println(s)
	}
}`);
  },
  question: ({ buffer }) => (buffer === "0" ? {
    id: "stages-overlap", after: (e) => e.type === "pass" && e.ch === "nums" && e.token.value === 1,
    ask: "`square` has the first number. Can `gen` already go on to the second one?",
    options: [
      { text: "No, the first has to reach `main`", why: "`gen` only talks to `square`. It doesn’t know that `main` exists." },
      { text: "Yes, right away", why: "The stages run side by side. While `square` handles 1, `gen` gets 2 ready, and then waits until `square` can take it.", correct: true },
      { text: "Yes, and it can send all three", why: "There’s no buffer, so each number has to wait until `square` takes it." },
    ],
  } : undefined),
  say: ({ event: e, name, snap }) => {
    const who = "g" in e ? quoteless(name(e.g)) : "";
    switch (e.type) {
      case "make": return e.ch === "nums" ? "`main` makes a channel between the first stage and the second." : "This channel goes between the second stage and `main`.";
      case "spawn": return name(e.child) === "gen" ? "The first stage makes numbers." : "The second stage squares whatever it gets.";
      case "block": return e.wait.kind === "send" ? `${who} has ${snap.goroutines[e.g].hand?.value} ready, but the next stage isn’t ready for it.` : `${who} waits for the stage before it.`;
      case "pass": return e.ch === "nums" ? `${e.token.value} moves on to \`square\`.` : `${e.token.value} moves on to \`main\`.`;
      case "put": return `${who} leaves ${e.token.value} in the buffer and carries on.`;
      case "take": return `${who} takes ${e.token.value} from the buffer.`;
      case "close": return e.ch === "nums" ? "`gen` has no more numbers, so it closes its channel." : "`square` passes the news on by closing its own channel.";
      case "zero": return e.ch === "nums" ? "`nums` is closed and empty, so the loop in `square` ends." : "`squares` is closed and empty, so the loop in `main` ends.";
      case "print": return `\`main\` prints ${e.text}.`;
      case "end": return `${who} is finished.`;
      case "exit": return "Every stage has shut down, one after the other.";
    }
  },
};

export const brokenPipe: Scenario = {
  id: "broken-pipe",
  title: "A stage that forgets to close",
  explains: ["zero"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  plan: turns(),
  build: ({ version }) => go(`
func main() {
	nums := make(chan int)
	squares := make(chan int)

	go func() { //@gen
		nums <- 7
		close(nums)
	}()

	go func() { //@square
		for n := range nums {
			squares <- n * n
		}${version === "fixed" ? "\n\t\tclose(squares)" : ""}
	}()

	for s := range squares {
		fmt.Println(s)
	}
}`),
  question: ({ version }) => (version === "broken" ? {
    id: "middle-open", after: (e) => e.type === "close",
    ask: "`gen` closes `nums`, so `square` will leave its loop and return. Will the loop in `main` end too?",
    options: [
      { text: "Yes, closing passes down the line", why: "It only does if each stage closes its own channel. Closing `nums` does nothing to `squares`." },
      { text: "Yes, once `square` returns", why: "A channel doesn’t close when the goroutine that sends on it returns." },
      { text: "No, it waits forever", why: "`main` reads from `squares`, and nobody closes that one.", correct: true },
    ],
  } : undefined),
  say: ({ event: e, params, name, snap }) => {
    const who = "g" in e ? quoteless(name(e.g)) : "";
    const broken = params.version === "broken";
    switch (e.type) {
      case "spawn": return name(e.child) === "gen" ? "The first stage sends one number." : "The second stage squares it.";
      case "block": return e.wait.kind === "send" ? `${who} has ${snap.goroutines[e.g].hand?.value} ready and waits for the next stage.` : `${who} waits for the stage before it.`;
      case "pass": return `${e.token.value} moves on to ${quoteless(name(e.to))}.`;
      case "close": return e.ch === "nums" ? "`gen` closes `nums`." : "`square` closes `squares`, so `main` knows as well.";
      case "zero": return e.ch === "nums" ? (broken ? "The loop in `square` ends. Nothing comes after it." : "The loop in `square` ends, and it goes on to `close(squares)`.") : "The loop in `main` ends.";
      case "end": return name(e.g) === "square" && broken ? "`square` returns, and leaves `squares` open." : `${who} is finished.`;
      case "deadlock": return "`main` waits for another square, but both stages are gone. Go stops the program.";
      case "print": return `\`main\` prints ${e.text}.`;
    }
  },
};
