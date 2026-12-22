import type { LessonSlug } from "@/content/lessons";
import type { Session } from "@/player/session";
import type { Survey, Way } from "./open";

/** A program with something wrong or missing, and what it should do instead. There is one for each lesson. */
export interface Challenge {
  id: string;
  lesson: LessonSlug;
  name: string;
  goal: string;
  code: string;
  hint: string;
  /** One way to do it. There are always others. */
  answer: string;
  /** What it has to print, whoever runs first. */
  prints: string[];
  anyOrder?: boolean;
  /** Says what is still missing when the output alone isn't enough. */
  needs?: (session: Session, survey: Survey) => string | false | undefined;
}

const goroutines = ({ run }: Session) => run.snapshots.at(-1)!.goroutines.length;
const buffered = ({ run }: Session) => Object.entries(run.snapshots.at(-1)!.channels).some(([name, c]) => c.cap > 0 && !name.includes("@"));
const sleeps = ({ program }: Session) => /\btime\.Sleep\b/.test(program.source.replace(/\/\/.*$/gm, ""));
const HOPE = "`time.Sleep` only hopes that the other goroutine is fast enough. On a slow computer it may not be. Really wait for it.";

export const challenges: Challenge[] = [
  {
    id: "wait", lesson: "goroutines", name: "Wait for the worker",
    goal: "Sometimes this prints nothing, because `main` leaves before the worker gets its turn. Make it print `hello` every time.",
    code: `func main() {
	go func() { // worker
		fmt.Println("hello")
	}()
}`,
    hint: "`main` needs a way to find out that the worker is finished. The worker could send something on a channel when it’s done, or you could use a `sync.WaitGroup`.",
    answer: `func main() {
	done := make(chan bool)

	go func() { // worker
		fmt.Println("hello")
		done <- true
	}()

	<-done
}`,
    prints: ["hello"],
    needs: (s) => (goroutines(s) < 2 ? "Keep the worker. It should be the one that prints." : sleeps(s) && HOPE),
  },
  {
    id: "count", lesson: "waitgroup", name: "Count before you start",
    goal: "`Wait` can return too early here. Make sure that `all done` is always the last line, after both tasks.",
    code: `func main() {
	var wg sync.WaitGroup

	for i := range 2 {
		go func() { // task #
			wg.Add(1)
			defer wg.Done()
			fmt.Println("task", i)
		}()
	}

	wg.Wait()
	fmt.Println("all done")
}`,
    hint: "If `main` gets to `Wait` before any task has started, the counter is still 0. Who should raise the counter, and when?",
    answer: `func main() {
	var wg sync.WaitGroup

	for i := range 2 {
		wg.Add(1)
		go func() { // task #
			defer wg.Done()
			fmt.Println("task", i)
		}()
	}

	wg.Wait()
	fmt.Println("all done")
}`,
    prints: ["task 0", "task 1", "all done"], anyOrder: true,
    needs: (s, { ways }) => (ways.some((w) => w.output.at(-1) !== "all done") ? "`all done` isn’t always the last line yet." : goroutines(s) < 3 ? "Keep both tasks in goroutines of their own." : sleeps(s) && HOPE),
  },
  {
    id: "meet", lesson: "unbuffered-channels", name: "Somebody has to be there",
    goal: "`main` sends a value and waits for somebody to take it, but nobody else is there. Get `hi` printed without using a buffer.",
    code: `func main() {
	ch := make(chan string)

	ch <- "hi"
	fmt.Println(<-ch)
}`,
    hint: "The send and the receive have to happen at the same time, so one goroutine can’t do both. Move one of them into a second goroutine.",
    answer: `func main() {
	ch := make(chan string)

	go func() { // sender
		ch <- "hi"
	}()

	fmt.Println(<-ch)
}`,
    prints: ["hi"],
    needs: (s) => (buffered(s) ? "That works, but try it without a buffer." : goroutines(s) < 2 && "The value should go through the channel, from one goroutine to another."),
  },
  {
    id: "room", lesson: "buffered-channels", name: "Make room for three",
    goal: "`main` wants to leave three values in the channel and pick them up later. Make that work without starting another goroutine.",
    code: `func main() {
	ch := make(chan int)

	ch <- 1
	ch <- 2
	ch <- 3
	close(ch)

	for v := range ch {
		fmt.Println(v)
	}
}`,
    hint: "The second number in `make(chan int, …)` says how many values can wait in the channel.",
    answer: `func main() {
	ch := make(chan int, 3)

	ch <- 1
	ch <- 2
	ch <- 3
	close(ch)

	for v := range ch {
		fmt.Println(v)
	}
}`,
    prints: ["1", "2", "3"],
    needs: (s) => (goroutines(s) > 1 ? "That works, but `main` can do it alone." : !buffered(s) && "Let the values wait in the channel."),
  },
  {
    id: "close", lesson: "close-and-range", name: "Tell them it’s over",
    goal: "All three numbers get printed, and then the program is stuck. Make it end by itself.",
    code: `func main() {
	ch := make(chan int)

	go func() { // sender
		for i := range 3 {
			ch <- i
		}
	}()

	for v := range ch {
		fmt.Println(v)
	}
}`,
    hint: "`range` keeps asking for the next value until the channel is closed. The sender is the one who knows that there won’t be any more.",
    answer: `func main() {
	ch := make(chan int)

	go func() { // sender
		for i := range 3 {
			ch <- i
		}
		close(ch)
	}()

	for v := range ch {
		fmt.Println(v)
	}
}`,
    prints: ["0", "1", "2"],
    needs: (s) => goroutines(s) < 2 && "Keep the sender in a goroutine of its own.",
  },
  {
    id: "timeout", lesson: "select", name: "Don’t wait forever",
    goal: "The answer takes 80 ms, and that’s too long. Stop waiting after 50 ms, and print `too slow` instead.",
    code: `func main() {
	answer := make(chan string)

	go func() { // slow
		time.Sleep(80 * time.Millisecond)
		answer <- "found it"
	}()

	fmt.Println(<-answer)
}`,
    hint: "A `select` can wait for two things at once: the answer, and `time.After(50 * time.Millisecond)`.",
    answer: `func main() {
	answer := make(chan string)

	go func() { // slow
		time.Sleep(80 * time.Millisecond)
		answer <- "found it"
	}()

	select {
	case a := <-answer:
		fmt.Println(a)
	case <-time.After(50 * time.Millisecond):
		fmt.Println("too slow")
	}
}`,
    prints: ["too slow"],
    needs: (s, { latest }) => (goroutines(s) < 2 ? "Keep the slow goroutine. You can’t make it any faster." : latest !== 50 && `It should give up after 50 ms, but it ends after ${latest} ms.`),
  },
  {
    id: "both", lesson: "races-and-mutex", name: "Keep both updates",
    goal: "Two goroutines add 1, but sometimes the result is 1. Make it print `2` every time, without a data race.",
    code: `func main() {
	count := 0
	var wg sync.WaitGroup

	for range 2 {
		wg.Go(func() { // add #
			count++
		})
	}

	wg.Wait()
	fmt.Println(count)
}`,
    hint: "`count++` reads, adds and writes. Nobody else may touch `count` in between, and a `sync.Mutex` can take care of that.",
    answer: `func main() {
	count := 0
	var mu sync.Mutex
	var wg sync.WaitGroup

	for range 2 {
		wg.Go(func() { // add #
			mu.Lock()
			count++
			mu.Unlock()
		})
	}

	wg.Wait()
	fmt.Println(count)
}`,
    prints: ["2"],
    needs: (s) => goroutines(s) < 3 && "Keep both goroutines. Each of them should add 1.",
  },
  {
    id: "locks", lesson: "deadlocks-and-leaks", name: "Two locks, two people",
    goal: "Ann and Bob both need both locks. Usually that works, but sometimes they wait for each other forever. Make a deadlock impossible.",
    code: `func main() {
	var pen, paper sync.Mutex
	var wg sync.WaitGroup

	wg.Go(func() { // ann
		pen.Lock()
		paper.Lock()
		fmt.Println("ann writes")
		paper.Unlock()
		pen.Unlock()
	})
	wg.Go(func() { // bob
		paper.Lock()
		pen.Lock()
		fmt.Println("bob writes")
		pen.Unlock()
		paper.Unlock()
	})

	wg.Wait()
}`,
    hint: "It goes wrong when each of them holds one lock and wants the other one. What if they both start with the same lock?",
    answer: `func main() {
	var pen, paper sync.Mutex
	var wg sync.WaitGroup

	wg.Go(func() { // ann
		pen.Lock()
		paper.Lock()
		fmt.Println("ann writes")
		paper.Unlock()
		pen.Unlock()
	})
	wg.Go(func() { // bob
		pen.Lock()
		paper.Lock()
		fmt.Println("bob writes")
		paper.Unlock()
		pen.Unlock()
	})

	wg.Wait()
}`,
    prints: ["ann writes", "bob writes"], anyOrder: true,
    needs: (s) => (goroutines(s) < 3 ? "Keep Ann and Bob in goroutines of their own." : Object.keys(s.run.snapshots.at(-1)!.mutexes).length < 2 && "They both still need the pen and the paper."),
  },
  {
    id: "share", lesson: "worker-pool", name: "Get more hands",
    goal: "Each job takes 30 ms, and one worker does both, so it takes 60 ms. Get both done in 30 ms.",
    code: `func worker(jobs <-chan int, results chan<- int) {
	for n := range jobs {
		time.Sleep(30 * time.Millisecond)
		results <- n * 10
	}
}

func main() {
	jobs := make(chan int, 2)
	results := make(chan int, 2)

	go worker(jobs, results)

	for n := range 2 {
		jobs <- n + 1
	}
	close(jobs)

	for range 2 {
		fmt.Println(<-results)
	}
}`,
    hint: "The jobs are already waiting in a channel, and any number of workers can take jobs from it. How many do you need?",
    answer: `func worker(jobs <-chan int, results chan<- int) {
	for n := range jobs {
		time.Sleep(30 * time.Millisecond)
		results <- n * 10
	}
}

func main() {
	jobs := make(chan int, 2)
	results := make(chan int, 2)

	for range 2 {
		go worker(jobs, results)
	}

	for n := range 2 {
		jobs <- n + 1
	}
	close(jobs)

	for range 2 {
		fmt.Println(<-results)
	}
}`,
    prints: ["10", "20"], anyOrder: true,
    needs: (s, { latest }) => (!/30 \* time\.Millisecond/.test(s.program.source) ? "Each job still has to take 30 ms." : latest > 30 && `It still takes ${latest} ms.`),
  },
  {
    id: "stage", lesson: "pipeline", name: "Add a stage",
    goal: "This prints 1, 2 and 3. Put a stage in the middle that doubles every number, so that it prints `2`, `4` and `6`.",
    code: `func gen(nums ...int) <-chan int {
	out := make(chan int)
	go func() { // gen
		defer close(out)
		for _, n := range nums {
			out <- n
		}
	}()
	return out
}

func main() {
	for n := range gen(1, 2, 3) {
		fmt.Println(n)
	}
}`,
    hint: "Write a function `double(in <-chan int) <-chan int`. It looks a lot like `gen`, but it goes through `in` instead of `nums`. Then `main` can use `double(gen(1, 2, 3))`.",
    answer: `func gen(nums ...int) <-chan int {
	out := make(chan int)
	go func() { // gen
		defer close(out)
		for _, n := range nums {
			out <- n
		}
	}()
	return out
}

func double(in <-chan int) <-chan int {
	out := make(chan int)
	go func() { // double
		defer close(out)
		for n := range in {
			out <- n * 2
		}
	}()
	return out
}

func main() {
	for n := range double(gen(1, 2, 3)) {
		fmt.Println(n)
	}
}`,
    prints: ["2", "4", "6"],
    needs: (s) => goroutines(s) < 3 && "That prints the right numbers. Now let a third goroutine do the doubling.",
  },
  {
    id: "merge", lesson: "fan-out-fan-in", name: "Close it at the right time",
    goal: "The workers wait for `main` to receive, and `main` waits for the workers to finish. Print both results, and end normally. Don’t use a buffer.",
    code: `func main() {
	results := make(chan int)
	var wg sync.WaitGroup

	for i := range 2 {
		wg.Go(func() { // worker #
			results <- i * 10
		})
	}

	wg.Wait()
	close(results)

	for r := range results {
		fmt.Println(r)
	}
}`,
    hint: "`main` should start receiving right away. Then somebody else has to wait for the workers and close the channel.",
    answer: `func main() {
	results := make(chan int)
	var wg sync.WaitGroup

	for i := range 2 {
		wg.Go(func() { // worker #
			results <- i * 10
		})
	}

	go func() { // closer
		wg.Wait()
		close(results)
	}()

	for r := range results {
		fmt.Println(r)
	}
}`,
    prints: ["0", "10"], anyOrder: true,
    needs: (s) => (buffered(s) ? "That works, but try it without a buffer." : goroutines(s) < 3 && "Keep both workers."),
  },
  {
    id: "stop", lesson: "context-cancellation", name: "Leave nobody behind",
    goal: "`main` takes two numbers and leaves, while the counter still wants to send more. Stop the counter first, and wait until it has finished.",
    code: `func main() {
	nums := make(chan int)

	go func() { // counter
		for i := 0; ; i++ {
			nums <- i
		}
	}()

	fmt.Println(<-nums)
	fmt.Println(<-nums)
}`,
    hint: "The counter needs a `select` with two cases: send the next number, or hear that it’s time to stop. You can use a context for that. A `sync.WaitGroup` tells you when the counter has really finished.",
    answer: `func main() {
	ctx, cancel := context.WithCancel(context.Background())
	nums := make(chan int)
	var wg sync.WaitGroup

	wg.Go(func() { // counter
		for i := 0; ; i++ {
			select {
			case nums <- i:
			case <-ctx.Done():
				return
			}
		}
	})

	fmt.Println(<-nums)
	fmt.Println(<-nums)
	cancel()
	wg.Wait()
}`,
    prints: ["0", "1"],
    needs: (s, { ways }) => (ways.some((w) => w.outcome.kind === "exit" && w.outcome.stopped.length) ? "The counter can still be running when `main` ends." : goroutines(s) < 2 && "Keep the counter in a goroutine of its own."),
  },
];

export const challengeFor = (lesson: string) => challenges.find((c) => c.lesson === lesson);

export interface Verdict { done: boolean; says: string; /** An order that shows what is still wrong. */ picks?: number[] }

/** Whether the program does what the challenge asks, in every order Go allows. */
export function judge(c: Challenge, session: Session, survey: Survey): Verdict {
  const { ways, race, complete } = survey;
  const not = (says: string, way?: Way): Verdict => ({ done: false, says, picks: way?.picks });
  const always = complete && ways.length === 1;
  const stuck = ways.find((w) => w.outcome.kind === "deadlock");
  if (stuck) return not(ways.every((w) => w.outcome.kind === "deadlock") ? "Whoever runs first, it ends in a deadlock." : "It can still end in a deadlock.", stuck);
  const panics = ways.find((w) => w.outcome.kind === "panic");
  if (panics) return not(always ? "It ends with a panic." : "It can still end with a panic.", panics);
  if (session.run.outcome.kind === "running" || !ways.length) return not("It doesn’t end by itself.");
  const sorted = (lines: string[]) => JSON.stringify(c.anyOrder ? [...lines].sort() : lines);
  const wrong = ways.find((w) => sorted(w.output) !== sorted(c.prints));
  if (wrong) return not(`It ${always ? "prints" : "can still print"} ${wrong.output.length ? wrong.output.map((l) => `\`${l}\``).join(", then ") : "nothing"}.`, wrong);
  if (race) return { done: false, says: `There is still a data race on \`${race.mem}\`.`, picks: race.picks };
  const missing = c.needs?.(session, survey);
  if (missing) return not(missing);
  if (!complete) return not("So far it looks right, but there are too many orders to try them all. A shorter program can be checked completely.");
  return { done: true, says: "Solved. It works in every order that Go allows." };
}
