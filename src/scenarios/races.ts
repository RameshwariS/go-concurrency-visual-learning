import { go } from "@/sim";
import { first, turns } from "./plans";
import type { Scenario } from "./types";

export const lost: Scenario = {
  id: "lost",
  title: "Adding 1, twice",
  explains: ["read", "write"],
  controls: [],
  runs: {
    legend: "Valid runs",
    options: [
      { key: "lost", label: "One update lost", plan: turns() },
      { key: "lucky", label: "Lucky", plan: first("main", "add 1", "add 2") },
    ],
  },
  build: () => go(`
func main() {
	count := 0
	var wg sync.WaitGroup

	for range 2 {
		wg.Go(func() { //@add #
			count++
		})
	}

	wg.Wait()
	fmt.Println(count)
}`),
  question: (_, run) => (run === "lost" ? {
    id: "both-read", after: (e, s) => e.type === "read" && e.g === 2 && s.memory.count.value === 0,
    ask: "Both goroutines have read `count`, and both got 0. Each of them now adds 1 and writes the result back. What will `count` be?",
    options: [
      { text: "2", why: "It would be, if the second goroutine had read `count` after the first one wrote it. It had already read 0." },
      { text: "1", why: "Both work out 0 + 1, so both write 1. The second write replaces the first, and one update is lost.", correct: true },
      { text: "Go reports an error", why: "Not by itself. A normal build runs this without a word. You only get a warning if you run it with `-race`." },
    ],
  } : undefined),
  say: ({ event: e, snap, name }) => {
    const other = "g" in e ? name(e.g === 1 ? 2 : 1) : "";
    switch (e.type) {
      case "spawn": return `\`main\` starts \`${name(e.child)}\`, which will add 1 to \`count\`.`;
      case "block": return "`main` waits for both of them.";
      case "read": {
        if (!e.g) return `Both are finished, so \`main\` reads the result. It’s ${e.token.value}.`;
        const pending = snap.goroutines.some((g) => g.id !== e.g && g.id !== 0 && g.hand);
        return pending ? `\`${name(e.g)}\` reads \`count\` too. \`${other}\` hasn’t written its result yet, so this one also gets ${e.token.value}.` : e.token.value ? `\`${name(e.g)}\` reads ${e.token.value}, because the first update is already in place.` : `\`count++\` looks like one step, but it’s three: read, add, write. \`${name(e.g)}\` reads ${e.token.value}.`;
      }
      case "write": return e.race && snap.goroutines.filter((g) => g.id && g.hand).length === 0 && e.token.value === 1
        ? `\`${name(e.g)}\` writes 1 as well. \`count\` was already 1, so its update changes nothing.`
        : `\`${name(e.g)}\` writes ${e.token.value} back.`;
      case "end": return `\`${name(e.g)}\` is finished.`;
      case "print": return e.text === "1" ? "Two goroutines added 1, and the result is 1." : "This time it’s 2, because the second read happened to come after the first write. Nothing in the program makes sure of that.";
    }
  },
};

export const locked: Scenario = {
  id: "locked",
  title: "One at a time",
  explains: ["wait.lock", "unlock"],
  controls: [],
  runs: {
    legend: "Who gets the lock first",
    options: [
      { key: "1", label: "add 1", plan: turns() },
      { key: "2", label: "add 2", plan: first("main", "add 2", "add 1") },
    ],
  },
  build: () => go(`
func main() {
	count := 0
	var mu sync.Mutex
	var wg sync.WaitGroup

	for range 2 {
		wg.Go(func() { //@add #
			mu.Lock()
			count++
			mu.Unlock()
		})
	}

	wg.Wait()
	fmt.Println(count)
}`),
  question: (_, run) => (run === "1" ? {
    id: "lock-held", after: "lock",
    ask: "`add 1` holds the lock. What happens when `add 2` calls `mu.Lock()`?",
    options: [
      { text: "It gets the lock as well", why: "Only one goroutine can hold a Mutex. That’s the whole idea." },
      { text: "It waits until the lock is free", why: "`Lock` doesn’t return until this goroutine has the lock, so it can’t read a value that is about to change.", correct: true },
      { text: "It skips the locked part", why: "Nothing is skipped. It runs the same lines, only later." },
    ],
  } : undefined),
  say: ({ event: e, name }) => {
    switch (e.type) {
      case "spawn": return `\`main\` starts \`${name(e.child)}\`.`;
      case "block": return e.wait.kind === "lock" ? `\`${name(e.g)}\` wants the lock too, so it has to wait. It hasn’t read \`count\` yet.` : "`main` waits for both of them.";
      case "lock": return `\`${name(e.g)}\` takes the lock. Until it lets go, nobody else can get past \`mu.Lock()\`.`;
      case "unlock": return `\`${name(e.g)}\` lets go of the lock. Its new value is in place before anyone else can read.`;
      case "read": return !e.g ? "Both are finished, so `main` can read the result without the lock." : `\`${name(e.g)}\` reads ${e.token.value}. No one else can be in the middle of an update.`;
      case "write": return `\`${name(e.g)}\` writes ${e.token.value}.`;
      case "end": return `\`${name(e.g)}\` is finished.`;
      case "print": return "It’s 2, whichever goroutine went first.";
    }
  },
};

export const halfLock: Scenario = {
  id: "half-lock",
  title: "Locking only the write",
  explains: ["read"],
  controls: [{ id: "version", legend: "Version", options: [{ value: "broken", label: "Broken" }, { value: "fixed", label: "Fixed" }] }],
  plan: turns(),
  build: ({ version }) => go(version === "broken" ? `
func main() {
	count := 0
	var mu sync.Mutex
	var wg sync.WaitGroup

	for range 2 {
		wg.Go(func() { //@add #
			n := count
			mu.Lock()
			count = n + 1
			mu.Unlock()
		})
	}

	wg.Wait()
	fmt.Println(count)
}` : `
func main() {
	count := 0
	var mu sync.Mutex
	var wg sync.WaitGroup

	for range 2 {
		wg.Go(func() { //@add #
			mu.Lock()
			n := count
			count = n + 1
			mu.Unlock()
		})
	}

	wg.Wait()
	fmt.Println(count)
}`),
  question: ({ version }) => (version === "broken" ? {
    id: "write-locked", after: (e) => e.type === "spawn" && e.child === 2,
    ask: "Every write to `count` is inside the lock, but the read comes before it. Is this program safe?",
    options: [
      { text: "Yes, only writes need the lock", why: "A read outside the lock can pick up a value that is about to be replaced." },
      { text: "No, an update can still get lost", why: "Both can read 0 before either takes the lock. Then they politely take turns writing 1.", correct: true },
      { text: "No, it will deadlock", why: "Each goroutine takes the lock and gives it back, so nobody gets stuck." },
    ],
  } : undefined),
  say: ({ event: e, params, name }) => {
    const broken = params.version === "broken";
    switch (e.type) {
      case "spawn": return `\`main\` starts \`${name(e.child)}\`.`;
      case "read": return !e.g ? "Both are finished, so `main` reads the result." : broken ? `\`${name(e.g)}\` reads ${e.token.value}, without the lock.` : `\`${name(e.g)}\` reads ${e.token.value} while it holds the lock.`;
      case "block": return e.wait.kind === "lock" ? (broken ? `\`${name(e.g)}\` waits for the lock, but it already has an old value in its hand.` : `\`${name(e.g)}\` waits for the lock before it reads anything.`) : "`main` waits for both of them.";
      case "write": return `\`${name(e.g)}\` writes ${e.token.value}.`;
      case "lock": return `\`${name(e.g)}\` takes the lock.`;
      case "unlock": return `\`${name(e.g)}\` lets go of the lock.`;
      case "end": return `\`${name(e.g)}\` is finished.`;
      case "print": return broken ? "The writes took turns, and one update still got lost." : "The read and the write are locked together, so the result is always 2.";
    }
  },
};
