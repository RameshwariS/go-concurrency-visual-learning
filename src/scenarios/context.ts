import { go } from "@/sim";
import { first } from "./plans";
import type { Scenario } from "./types";

export const cancel: Scenario = {
  id: "cancel",
  title: "Telling a goroutine to stop",
  explains: ["ctx", "cancel"],
  controls: [],
  plan: first("gen"),
  build: () => go(`
func main() {
	ctx, cancel := context.WithCancel(context.Background())
	nums := make(chan int)

	go func() { //@gen
		for n := 1; ; n++ {
			select {
			case nums <- n:
			case <-ctx.Done():
				fmt.Println("gen stops")
				return
			}
		}
	}()

	fmt.Println(<-nums)
	fmt.Println(<-nums)
	cancel()
	time.Sleep(10 * time.Millisecond)
}`),
  question: () => ({
    id: "after-cancel", after: (e, s) => e.type === "print" && s.output.length === 2,
    ask: "`main` has two numbers and doesn’t want any more. It’s about to call `cancel()`. What does that do to `gen`?",
    options: [
      { text: "It stops `gen` wherever it is", why: "Nothing in Go can stop another goroutine from the outside. It has to return by itself." },
      { text: "It closes `ctx.Done()`, and `gen` notices", why: "`cancel` only closes a channel. It works because `gen` is listening to that channel in its `select`.", correct: true },
      { text: "It closes `nums`", why: "The context knows nothing about `nums`. It has a channel of its own." },
    ],
  }),
  say: ({ event: e, snap }) => {
    switch (e.type) {
      case "ctx": return "`main` makes a context. It comes with a `cancel` function and a channel, `ctx.Done()`.";
      case "make": return "`main` makes the channel for the numbers.";
      case "spawn": return "`main` starts `gen`, which would send numbers forever.";
      case "block": return e.wait.kind === "select" ? "`gen` waits for two things at once: somebody who takes the next number, or a signal to stop." : e.wait.kind === "sleep" ? "`main` waits a moment, so that we can see what `gen` does." : "`main` waits for a number.";
      case "pass": return `\`main\` is there to take it, so \`select\` picks the send, and ${e.token.value} crosses.`;
      case "print": return e.g ? "`gen` could clean up here. Then it returns." : `\`main\` prints ${e.text}.`;
      case "cancel": return "`main` calls `cancel`. That closes `ctx.Done()`, and does nothing else.";
      case "zero": return "`gen` was waiting on `ctx.Done()`. It’s closed now, so that case is ready.";
      case "end": return "`gen` has returned. Nothing is left behind.";
      case "tick": return `${snap.now} ms have passed.`;
    }
  },
};

export const deadline: Scenario = {
  id: "deadline",
  title: "One deadline for everyone",
  explains: ["ctx", "tick"],
  controls: [{ id: "limit", legend: "Time limit", options: [{ value: "50", label: "50 ms" }, { value: "100", label: "100 ms" }] }],
  plan: first("main", "w1", "w2"),
  build: ({ limit }) => go(`
func main() {
	ctx, cancel := context.WithTimeout(context.Background(), ${limit}*time.Millisecond)
	defer cancel()
	var wg sync.WaitGroup

	for _, ms := range []int{40, 80} {
		wg.Go(func() { //@w#
			select {
			case <-time.After(time.Duration(ms) * time.Millisecond):
				fmt.Println("done after", ms)
			case <-ctx.Done():
				fmt.Println("gave up")
			}
		})
	}

	wg.Wait()
}`),
  question: ({ limit }) => ({
    id: `deadline-${limit}`, after: (e) => e.type === "block" && e.wait.kind === "wg",
    ask: `\`w1\` needs 40 ms and \`w2\` needs 80 ms. The context ends after ${limit} ms. Who gets to finish?`,
    options: [
      { text: "Both", why: limit === "100" ? "80 ms is still inside the limit, so nobody has to give up." : "`w2` would need 80 ms, and the context ends at 50.", correct: limit === "100" },
      { text: "Only w1", why: limit === "50" ? "It’s done at 40 ms. When the context ends at 50, `w2` is still working, so it gives up." : "`w2` is done at 80 ms, before the limit of 100.", correct: limit === "50" },
      { text: "Nobody", why: "`w1` is done at 40 ms, well before the limit." },
    ],
  }),
  say: ({ event: e, snap, name, params }) => {
    const who = "g" in e ? `\`${name(e.g)}\`` : "";
    switch (e.type) {
      case "ctx": return `\`main\` makes a context that cancels itself after ${params.limit} ms.`;
      case "spawn": return `\`main\` starts \`${name(e.child)}\` and gives it the same context.`;
      case "block": return e.wait.kind === "wg" ? "`main` waits for both workers." : `${who} waits for its own work or for the end of the context.`;
      case "tick": return `${snap.now} ms have passed.`;
      case "zero": return `The time is up. \`ctx.Done()\` is closed, so ${who} stops waiting for its work.`;
      case "take": return `The work of ${who} is done.`;
      case "print": return e.text.startsWith("gave") ? `${who} gives up instead of holding everyone up.` : `${who} finished in time.`;
      case "wg.done": return e.count ? `${who} is done. One worker is left.` : `${who} is done as well, so \`main\` can go on.`;
      case "end": return `${who} is finished.`;
      case "cancel": return "The deferred `cancel` runs. Always call it, even after a timeout, so the context lets go of everything it used.";
      case "exit": return `The program ends after ${snap.now} ms.`;
    }
  },
};

export const deaf: Scenario = {
  id: "deaf",
  title: "Not listening",
  explains: ["send"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  // `gen` has to be waiting at its next send before `main` cancels.
  plan: first("gen"),
  build: ({ version }) => go(`
func main() {
	ctx, cancel := context.WithCancel(context.Background())
	nums := make(chan int)

	go func() { //@gen
		for n := 1; ctx.Err() == nil; n++ {
			${version === "broken" ? "nums <- n" : `select {
			case nums <- n:
			case <-ctx.Done():
			}`}
		}
		fmt.Println("gen stops")
	}()

	fmt.Println(<-nums)
	cancel()
	time.Sleep(10 * time.Millisecond)
	fmt.Println("main is done")
}`),
  question: ({ version }) => (version === "broken" ? {
    id: "deaf-gen", after: (e) => e.type === "print",
    ask: "`gen` checks `ctx.Err()` before every number. `main` is about to cancel. Will “gen stops” be printed?",
    options: [
      { text: "Yes, at the next check", why: "It never gets to the next check. It’s already waiting to send 2, and nobody will receive it." },
      { text: "No, it’s stuck in the send", why: "The check only helps between sends. Once `gen` waits at `nums <- n`, it can’t hear the cancel.", correct: true },
      { text: "Yes, `cancel` wakes it up", why: "`cancel` closes `ctx.Done()`. It only wakes goroutines that are waiting on that channel." },
    ],
  } : undefined),
  say: ({ event: e, params, snap }) => {
    const broken = params.version === "broken";
    switch (e.type) {
      case "ctx": return "`main` makes a context that it can cancel.";
      case "make": return "`main` makes the channel for the numbers.";
      case "spawn": return "`main` starts `gen`, which sends numbers until it’s told to stop.";
      case "default": return "`gen` checks the context. It isn’t canceled, so the loop goes on.";
      case "block": return e.wait.kind === "sleep" ? "`main` waits a moment." : !e.g ? "`main` waits for a number." : broken ? "`gen` waits for someone to take the next number. This is all it’s waiting for." : "`gen` waits for someone to take the next number, or for a cancel.";
      case "cancel": return broken ? "`main` cancels. `ctx.Done()` closes, but `gen` isn’t listening to it." : "`main` cancels, and `gen` is listening.";
      case "zero": return e.woke ? "`ctx.Done()` is closed, so that case is ready and `gen` stops waiting." : "`gen` checks the context again. This time it’s canceled.";
      case "print": return e.g ? "`gen` leaves the loop and stops, as it should." : e.text === "main is done" ? (broken ? "`gen` never said that it stopped." : "By now `gen` is gone.") : `\`main\` prints ${e.text}.`;
      case "tick": return `${snap.now} ms have passed.`;
      case "end": return "`gen` is finished.";
      case "exit": return broken ? "`gen` was stuck until the very end. In a server it would stay forever." : undefined;
    }
  },
};
