import { count } from "@/player/narrate";
import { go } from "@/sim";
import { first, turns } from "./plans";
import type { Scenario } from "./types";

const JOBS = 4;
const finishAt = (workers: number) => Math.ceil(JOBS / workers) * 100;

export const pool: Scenario = {
  id: "pool",
  title: "A few workers, many jobs",
  explains: ["take", "zero"],
  controls: [{ id: "workers", legend: "Workers", start: "2", options: ["1", "2", "3"].map((v) => ({ value: v, label: v })) }],
  plan: first("main", "w1", "w2", "w3"),
  build: ({ workers }) => go(`
func main() {
	jobs := make(chan int, ${JOBS})
	var wg sync.WaitGroup

	for range ${workers} {
		wg.Go(func() { //@w#
			for job := range jobs {
				time.Sleep(100 * time.Millisecond)
				fmt.Println("finished job", job)
			}
		})
	}

	for i := range ${JOBS} {
		jobs <- i + 1
	}
	close(jobs)
	wg.Wait()
}`),
  question: ({ workers }) => {
    const n = Number(workers);
    const right = finishAt(n);
    const wrong = [400, 200, 100].filter((t) => t !== right).slice(0, 2);
    return {
      id: `pool-time-${workers}`, after: (e) => e.type === "spawn" && e.child === n,
      ask: `There are four jobs, and each one takes 100 ms. With ${count(n, "worker")}, how long does it take until all of them are done?`,
      options: [right, ...wrong].sort((a, b) => b - a).map((t) => ({
        text: `${t} ms`, correct: t === right,
        why: t === right
          ? (n === 1 ? "One worker does the jobs one after another, so it’s four times 100 ms." : n === 2 ? "Two jobs run at a time, so the four of them take two rounds." : "Three jobs run in the first round. The fourth has to wait for a second one, so the third worker didn’t save any time here.")
          : t > right ? "That would be the time without anything running side by side." : t === 100 ? "All four would have to run at the same time, and there aren’t enough workers for that." : "That would need more workers.",
      })),
    };
  },
  say: ({ event: e, snap, name }) => {
    const who = "g" in e ? `\`${name(e.g)}\`` : "";
    switch (e.type) {
      case "make": return "`main` makes a channel with room for all four jobs.";
      case "spawn": return `\`main\` starts \`${name(e.child)}\`. It will take jobs until there are no more.`;
      case "block": return e.wait.kind === "sleep" ? `${who} is working on job ${snap.goroutines[e.g].vars.job}.` : e.wait.kind === "wg" ? "`main` waits for the workers to finish what they have." : `${who} is free and waits for a job.`;
      case "put": return `Job ${e.token.value} goes into the queue.`;
      case "take": return `${who} is free, so it takes job ${e.token.value}. No other worker will get that one.`;
      case "tick": return `${snap.now} ms have passed.`;
      case "print": return `${who} finishes job ${e.text.split(" ").at(-1)}.`;
      case "close": return "`main` closes `jobs`. The workers will still get everything that is in it.";
      case "zero": return `No jobs are left, so the loop of ${who} ends.`;
      case "wg.done": return e.count ? `${who} is done. ${e.count === 1 ? "One more worker" : "Two more workers"} to go.` : "The last worker is done, so `main` can go on.";
      case "end": return `${who} is finished.`;
      case "exit": return `Everything is done after ${snap.now} ms.`;
    }
  },
};

export const results: Scenario = {
  id: "results",
  title: "Who closes the results?",
  explains: ["zero", "wait.wg"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  plan: turns(),
  build: ({ version }) => go(version === "broken" ? `
func main() {
	jobs := make(chan int, 2)
	results := make(chan int)
	jobs <- 3
	jobs <- 4
	close(jobs)

	for range 2 {
		go func() { //@w#
			for n := range jobs {
				results <- n * n
			}
		}()
	}

	for r := range results {
		fmt.Println(r)
	}
}` : `
func main() {
	jobs := make(chan int, 2)
	results := make(chan int)
	jobs <- 3
	jobs <- 4
	close(jobs)

	var wg sync.WaitGroup
	for range 2 {
		wg.Go(func() { //@w#
			for n := range jobs {
				results <- n * n
			}
		})
	}
	go func() { //@closer
		wg.Wait()
		close(results)
	}()

	for r := range results {
		fmt.Println(r)
	}
}`),
  question: ({ version }) => (version === "broken" ? {
    id: "results-open", after: (e, s) => e.type === "print" && s.output.length === 2,
    ask: "Both results are in and there are no more jobs. What does `main` do now?",
    options: [
      { text: "It ends, because the workers are done", why: "`range` doesn’t look at the workers. It only ends when `results` is closed." },
      { text: "It waits for a third result and crashes", why: "Nobody closes `results`, so `range` waits. Once the workers have returned, that’s a deadlock.", correct: true },
      { text: "It prints a 0", why: "A 0 only comes out of a closed channel, and this one is open." },
    ],
  } : undefined),
  say: ({ event: e, name, params }) => {
    const who = "g" in e ? `\`${name(e.g)}\`` : "";
    switch (e.type) {
      case "put": return `\`main\` puts job ${e.token.value} in the buffer.`;
      case "close": return e.g ? "The workers are done, so nobody will send again. Now it’s safe to close `results`." : "`main` closes `jobs`. Both jobs stay in the buffer.";
      case "spawn": return name(e.child) === "closer" ? "`main` starts one more goroutine. Its only task is to close `results` at the right moment." : `\`main\` starts \`${name(e.child)}\`.`;
      case "take": return `${who} takes job ${e.token.value}.`;
      case "block": return e.wait.kind === "wg" ? "The closer waits until both workers are done." : e.wait.kind === "send" ? `${who} has a result and waits for \`main\` to take it.` : "`main` waits for a result.";
      case "zero": return e.g ? `\`jobs\` is empty and closed, so the loop of ${who} ends.` : "`results` is closed, so the loop in `main` ends.";
      case "end": return params.version === "broken" ? `${who} returns. It can’t close \`results\`, because the other worker might still be using it.` : `${who} is finished.`;
      case "wg.done": return e.count ? `${who} is done. One worker is left.` : `${who} is done too, and that wakes the closer.`;
      case "deadlock": return "The workers are gone and `main` still waits for a result. Go stops the program.";
      case "print": return `\`main\` prints ${e.text}.`;
    }
  },
};
