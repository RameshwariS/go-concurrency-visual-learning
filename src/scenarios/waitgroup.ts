import { go } from "@/sim";
import { first, turns } from "./plans";
import type { Scenario } from "./types";

export const counter: Scenario = {
  id: "counter",
  title: "Waiting for two tasks",
  explains: ["spawn.wg", "wg.add", "wait.wg", "wg.done"],
  controls: [{ id: "style", legend: "Written with", options: [{ value: "go", label: "wg.Go" }, { value: "add", label: "Add and Done" }] }],
  runs: {
    legend: "Who gets there first",
    options: [{ key: "main", label: "main", plan: turns() }, { key: "tasks", label: "the tasks", plan: first("task 1", "task 2") }],
  },
  build: ({ style }) => go(style === "go" ? `
func main() {
	var wg sync.WaitGroup

	for i := range 2 {
		wg.Go(func() { //@task #
			fmt.Println("task", i+1)
		})
	}

	wg.Wait()
	fmt.Println("all done")
}` : `
func main() {
	var wg sync.WaitGroup

	for i := range 2 {
		wg.Add(1)
		go func() { //@task #
			defer wg.Done()
			fmt.Println("task", i+1)
		}()
	}

	wg.Wait()
	fmt.Println("all done")
}`),
  question: (_, run) => (run === "main" ? {
    id: "when-wait-ends", after: (e, s) => e.type === "spawn" && e.child === 2 && s.waitGroups.wg.count === 2,
    ask: "The counter is at 2, and `main` is about to call `wg.Wait()`. When will `main` move on?",
    options: [
      { text: "When the first task finishes", why: "That only brings the counter down to 1. `Wait` needs it to reach 0." },
      { text: "When the counter reaches 0", why: "Each finished task takes one off the counter, and `Wait` returns at 0.", correct: true },
      { text: "Once both tasks have started", why: "They have already started. `Wait` is about tasks finishing." },
    ],
  } : undefined),
  say: ({ event: e, name }) => {
    switch (e.type) {
      case "wg.add": return `\`main\` adds 1 to the counter before it starts the goroutine. The counter is now ${e.count}.`;
      case "spawn": return `\`main\` starts ${name(e.child)}.`;
      case "block": return "`main` calls `wg.Wait()`. The counter isn’t 0 yet, so it stops here.";
      case "wg.pass": return "`main` calls `wg.Wait()`. The counter is already 0, so there is nothing to wait for.";
      case "wg.done": return e.count ? `${cap(name(e.g))} is done, so the counter goes down to ${e.count}. That isn’t 0 yet.` : e.woke.length ? `${cap(name(e.g))} is done and the counter reaches 0. That lets \`main\` go on.` : `${cap(name(e.g))} is done, and the counter reaches 0.`;
      case "print": return e.g ? `${cap(name(e.g))} does its work.` : "Every task is finished before `main` prints this.";
      case "end": return `${cap(name(e.g))} returns.`;
    }
  },
};

export const lateAdd: Scenario = {
  id: "late-add",
  title: "Counting too late",
  explains: ["spawn"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  plan: first("main"),
  build: ({ version }) => go(version === "broken" ? `
func main() {
	var wg sync.WaitGroup

	for i := range 2 {
		go func() { //@task #
			wg.Add(1)
			defer wg.Done()
			fmt.Println("task", i+1)
		}()
	}

	wg.Wait()
	fmt.Println("all done")
}` : `
func main() {
	var wg sync.WaitGroup

	for i := range 2 {
		wg.Add(1)
		go func() { //@task #
			defer wg.Done()
			fmt.Println("task", i+1)
		}()
	}

	wg.Wait()
	fmt.Println("all done")
}`),
  question: ({ version }) => (version === "broken" ? {
    id: "add-inside", after: (e) => e.type === "spawn" && e.child === 2,
    ask: "Here each task adds itself to the counter when it starts running. `main` is about to call `wg.Wait()`. What can go wrong?",
    options: [
      { text: "The counter can go below 0", why: "Each task still adds before it calls `Done`, so the counter never drops below 0." },
      { text: "`main` might not wait at all", why: "If `main` gets to `Wait` before any task has run, the counter is still 0 and `Wait` returns at once.", correct: true },
      { text: "Nothing, the order doesn’t matter", why: "It does. Starting a goroutine doesn’t mean that any of its lines have run yet." },
    ],
  } : undefined),
  say: ({ event: e, params, name }) => {
    switch (e.type) {
      case "spawn": return params.version === "broken" ? `\`main\` starts ${name(e.child)}. It hasn’t run yet, so the counter is still 0.` : `\`main\` starts ${name(e.child)}, which is already counted.`;
      case "wg.add": return `\`main\` counts the task first. The counter is now ${e.count}.`;
      case "wg.pass": return "`main` calls `wg.Wait()`. The counter is 0, so `main` doesn’t wait for anything.";
      case "block": return "`main` calls `wg.Wait()`. Both tasks are counted, so it really does wait.";
      case "wg.done": return e.count ? `One task is done. The counter goes down to ${e.count}.` : "The last task is done. The counter is 0, so `main` can go on.";
      case "print": return e.g ? `${cap(name(e.g))} does its work.` : params.version === "broken" ? "`main` says that everything is done, but nothing has run." : "This time it’s true.";
      case "end": return `${cap(name(e.g))} returns.`;
      case "exit": return params.version === "broken" ? "`main` returns, and both tasks are stopped before they could do anything." : undefined;
    }
  },
};

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
