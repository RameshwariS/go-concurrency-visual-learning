import { go } from "@/sim";
import { first, script } from "./plans";
import type { Scenario } from "./types";

export const hello: Scenario = {
  id: "hello",
  title: "Starting a goroutine",
  explains: ["start", "spawn", "exit"],
  controls: [],
  runs: {
    legend: "Valid runs",
    options: [
      { key: "cut", label: "No hello", plan: first("main") },
      { key: "first", label: "Hello first", plan: first("greeter") },
      { key: "second", label: "Hello last", plan: script("main greeter*2") },
    ],
  },
  build: () => go(`
func main() {
	go func() { //@greeter
		fmt.Println("hello")
	}()

	fmt.Println("main is done")
}`),
  question: () => ({
    id: "what-prints", after: "spawn",
    ask: "`main` has started a second goroutine. Which lines will this program print?",
    options: [
      { text: "Always both lines", why: "Nothing makes `main` wait. If it returns first, the program ends and “hello” never appears." },
      { text: "Only “main is done”", why: "That is one possible run. The new goroutine can also get its turn in time." },
      { text: "It can change from run to run", why: "Both goroutines can run now, and Go doesn’t promise an order. You can see all three results here.", correct: true },
    ],
  }),
  say: ({ event: e, snap }) => {
    switch (e.type) {
      case "spawn": return "`main` starts a second goroutine and goes straight on to its next line. The new one hasn’t run yet.";
      case "print": return e.g ? "The new goroutine gets its turn and prints." : snap.goroutines[1].status === "done" ? "`main` prints its own line." : "`main` keeps going and prints its own line. The other goroutine hasn’t run yet.";
      case "end": return "The new goroutine reaches the end of its function, so it’s finished.";
      case "exit": return e.stopped.length ? "`main` has reached its last line. The other goroutine is stopped before it could print." : "`main` returns, and the program ends.";
    }
  },
};

export const order: Scenario = {
  id: "order",
  title: "Three at once",
  explains: ["tick"],
  controls: [],
  runs: {
    legend: "Some valid runs",
    options: [
      { key: "210", label: "2, 1, 0", plan: first("main", "g3", "g2", "g1") },
      { key: "012", label: "0, 1, 2", plan: first("main", "g1", "g2", "g3") },
      { key: "120", label: "1, 2, 0", plan: first("main", "g2", "g3", "g1") },
    ],
  },
  build: () => go(`
func main() {
	for i := range 3 {
		go func() {
			fmt.Println(i)
		}()
	}

	time.Sleep(50 * time.Millisecond)
}`),
  question: () => ({
    id: "which-order", after: (e) => e.type === "spawn" && e.child === 3,
    ask: "The goroutines were started in the order 0, 1, 2. In which order do they print?",
    options: [
      { text: "0, 1, 2", why: "It can happen, but the order you start goroutines in is not the order they run in." },
      { text: "2, 1, 0", why: "You may see it, but it isn’t a rule. Nothing in the program sets an order." },
      { text: "Any order", why: "All three can run now. Without something to coordinate them, any order is allowed.", correct: true },
    ],
  }),
  say: ({ event: e }) => {
    switch (e.type) {
      case "spawn": return `\`main\` starts a goroutine with its own copy of \`i\`, which is ${e.child - 1}.`;
      case "block": return "`main` sleeps for 50 ms. Sleeping only pauses `main`, so the others can run.";
      case "print": return `This one had \`i\` = ${e.text}, so it prints ${e.text}.`;
      case "end": return "It’s finished.";
      case "tick": return "All three are finished and `main` is asleep, so the clock moves on by 50 ms.";
    }
  },
};

export const sleepy: Scenario = {
  id: "sleepy",
  title: "Guessing how long to wait",
  explains: ["sleep", "tick", "wait.wg"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Sleep" }, { value: "fixed", label: "WaitGroup" }] }],
  plan: first("main"),
  build: ({ version }) => go(version === "broken" ? `
func main() {
	go func() { //@saver
		time.Sleep(80 * time.Millisecond)
		fmt.Println("saved")
	}()

	time.Sleep(50 * time.Millisecond)
	fmt.Println("bye")
}` : `
func main() {
	var wg sync.WaitGroup

	wg.Go(func() { //@saver
		time.Sleep(80 * time.Millisecond)
		fmt.Println("saved")
	})

	wg.Wait()
	fmt.Println("bye")
}`),
  question: ({ version }) => (version === "broken" ? {
    id: "enough-sleep", after: (e) => e.type === "block" && e.g === 1,
    ask: "The work takes 80 ms and `main` waits 50 ms. What gets printed?",
    options: [
      { text: "saved, then bye", why: "`main` wakes up first, at 50 ms. The work still needs 30 more." },
      { text: "bye, then saved", why: "“bye” does come out, but then `main` returns and the program ends with the work unfinished." },
      { text: "Only bye", why: "`main` stops waiting at 50 ms, prints and returns. The work never gets to finish.", correct: true },
    ],
  } : undefined),
  say: ({ event: e, params }) => {
    switch (e.type) {
      case "spawn": return "A goroutine starts saving something. `main` can’t see how long it will take.";
      case "block": return e.wait.kind === "wg" ? "`main` waits at `wg.Wait()` for the goroutine to finish, however long that takes." : e.g ? "The work needs 80 ms." : "`main` sleeps for 50 ms and hopes that is enough.";
      case "tick": return e.now === 50 ? "50 ms have passed. `main` wakes up, but the work isn’t done." : "80 ms have passed and the work is done.";
      case "print": return e.g ? "The goroutine prints “saved”." : params.version === "broken" ? "`main` moves on, even though nothing was saved." : "Only now does `main` say goodbye.";
      case "wg.done": return "The goroutine is finished, so `main` can go on.";
      case "exit": return e.stopped.length ? "`main` returns and the program ends. The goroutine is stopped 30 ms before it was done." : "The program ends with everything saved.";
    }
  },
};
