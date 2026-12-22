import type { Program, Stmt } from "./types";

/** Programs written twice: as real Go, and as the statements the engine runs. */
export const cases: { name: string; program: Program }[] = [];
const add = (name: string, source: string, main: Stmt[], extra: Partial<Program> = {}) => cases.push({ name, program: { source, main, ...extra } });

add("nested sends and receives deadlock on two channels", `
func main() {
	a, b := make(chan int), make(chan int) //@mk
	go func() { //@go
		b <- 2 //@sb
		<-a //@ra
	}()
	a <- 1 //@sa
	<-b //@rb
}`, [
  { do: "make", ch: "a", at: "mk" }, { do: "make", ch: "b", at: "mk" },
  { do: "go", name: "w", at: "go", body: [{ do: "send", ch: "b", value: 2, at: "sb" }, { do: "recv", ch: "a", at: "ra" }] },
  { do: "send", ch: "a", value: 1, at: "sa" }, { do: "recv", ch: "b", at: "rb" },
]);

add("a full buffer deadlocks", `
func main() {
	ch := make(chan int, 1) //@mk
	ch <- 1 //@s1
	ch <- 2 //@s2
}`, [{ do: "make", ch: "ch", cap: 1, at: "mk" }, { do: "send", ch: "ch", value: 1, at: "s1" }, { do: "send", ch: "ch", value: 2, at: "s2" }]);

for (const [name, op, stmt] of [
  ["send on nil", "ch <- 1", { do: "send", ch: "ch", value: 1, at: "op" }],
  ["receive on nil", "<-ch", { do: "recv", ch: "ch", at: "op" }],
  ["close of nil", "close(ch)", { do: "close", ch: "ch", at: "op" }],
] as [string, string, Stmt][]) {
  add(name, `
func main() {
	var ch chan int //@nil
	${op} //@op
}`, [{ do: "nil", ch: "ch", at: "nil" }, stmt]);
}

add("closing under a waiting sender", `
func main() {
	ch := make(chan int) //@mk
	done := make(chan int) //@mk2
	go func() { //@go
		ch <- 1 //@s
	}()
	close(ch) //@c
	<-done //@r
}`, [
  { do: "make", ch: "ch", at: "mk" }, { do: "make", ch: "done", at: "mk2" },
  { do: "go", name: "w", at: "go", body: [{ do: "send", ch: "ch", value: 1, at: "s" }] },
  { do: "close", ch: "ch", at: "c" }, { do: "recv", ch: "done", at: "r" },
]);

add("draining a closed buffer", `
func main() {
	ch := make(chan int, 2) //@mk
	ch <- 7 //@s
	close(ch) //@c
	a, ok1 := <-ch //@r1
	b, ok2 := <-ch //@r2
	fmt.Println(a, ok1, b, ok2) //@p
}`, [
  { do: "make", ch: "ch", cap: 2, at: "mk" }, { do: "send", ch: "ch", value: 7, at: "s" }, { do: "close", ch: "ch", at: "c" },
  { do: "recv", ch: "ch", into: "a", ok: "ok1", at: "r1" }, { do: "recv", ch: "ch", into: "b", ok: "ok2", at: "r2" },
  { do: "print", value: (e) => `${e.a} ${e.ok1} ${e.b} ${e.ok2}`, at: "p" },
]);

add("range over a closed channel", `
func main() {
	ch := make(chan int) //@mk
	go func() { //@go
		for i := range 3 {
			ch <- i //@s
		}
		close(ch) //@c
	}()
	for v := range ch { //@r
		fmt.Println(v) //@p
	}
}`, [
  { do: "make", ch: "ch", at: "mk" },
  { do: "go", name: "w", at: "go", body: [{ do: "repeat", times: 3, as: "i", body: [{ do: "send", ch: "ch", value: (e) => e.i, at: "s" }] }, { do: "close", ch: "ch", at: "c" }] },
  { do: "range", ch: "ch", into: "v", at: "r", body: [{ do: "print", value: (e) => e.v, at: "p" }] },
]);

add("range without close deadlocks", `
func main() {
	ch := make(chan int) //@mk
	go func() { //@go
		ch <- 1 //@s
	}()
	for v := range ch { //@r
		fmt.Println(v) //@p
	}
}`, [
  { do: "make", ch: "ch", at: "mk" }, { do: "go", name: "w", at: "go", body: [{ do: "send", ch: "ch", value: 1, at: "s" }] },
  { do: "range", ch: "ch", into: "v", at: "r", body: [{ do: "print", value: (e) => e.v, at: "p" }] },
]);

add("select picks any ready case", `
func main() {
	a, b := make(chan int, 1), make(chan int, 1) //@mk
	a <- 1 //@sa
	b <- 2 //@sb
	select { //@sel
	case v := <-a: //@ca
		fmt.Println("a", v) //@pa
	case v := <-b: //@cb
		fmt.Println("b", v) //@pb
	}
}`, [
  { do: "make", ch: "a", cap: 1, at: "mk" }, { do: "make", ch: "b", cap: 1, at: "mk" },
  { do: "send", ch: "a", value: 1, at: "sa" }, { do: "send", ch: "b", value: 2, at: "sb" },
  { do: "select", at: "sel", cases: [
    { recv: "a", into: "v", at: "ca", body: [{ do: "print", value: (e) => `a ${e.v}`, at: "pa" }] },
    { recv: "b", into: "v", at: "cb", body: [{ do: "print", value: (e) => `b ${e.v}`, at: "pb" }] },
  ] },
]);

add("select with default, racing a sender", `
func main() {
	ch := make(chan int) //@mk
	go func() { //@go
		ch <- 1 //@s
	}()
	select { //@sel
	case <-ch: //@c
		fmt.Println("got it") //@p1
	default: //@d
		fmt.Println("nothing ready") //@p2
	}
}`, [
  { do: "make", ch: "ch", at: "mk" }, { do: "go", name: "w", at: "go", body: [{ do: "send", ch: "ch", value: 1, at: "s" }] },
  { do: "select", at: "sel", cases: [{ recv: "ch", at: "c", body: [{ do: "print", value: "got it", at: "p1" }] }], default: { at: "d", body: [{ do: "print", value: "nothing ready", at: "p2" }] } },
]);

add("an empty select", `
func main() {
	select {} //@s
}`, [{ do: "select", cases: [], at: "s" }]);

add("wg.Go workers print in any order", `
func main() {
	var wg sync.WaitGroup
	for i := range 3 {
		wg.Go(func() { //@go
			fmt.Println(i) //@p
		}) //@end
	}
	wg.Wait() //@w
	fmt.Println("done") //@d
}`, [
  { do: "repeat", times: 3, as: "i", body: [{ do: "go", name: (e) => `w${e.i}`, wg: "wg", at: "go", end: "end", body: [{ do: "print", value: (e) => e.i, at: "p" }] }] },
  { do: "wg.wait", wg: "wg", at: "w" }, { do: "print", value: "done", at: "d" },
]);

add("waiting on a counter that never drops", `
func main() {
	var wg sync.WaitGroup
	wg.Add(1) //@a
	wg.Wait() //@w
}`, [{ do: "wg.add", wg: "wg", n: 1, at: "a" }, { do: "wg.wait", wg: "wg", at: "w" }]);

add("a negative counter", `
func main() {
	var wg sync.WaitGroup
	wg.Done() //@d
}`, [{ do: "wg.done", wg: "wg", at: "d" }]);

add("locking twice", `
func main() {
	var mu sync.Mutex
	mu.Lock() //@a
	mu.Lock() //@b
}`, [{ do: "lock", mu: "mu", at: "a" }, { do: "lock", mu: "mu", at: "b" }]);

add("unlocking an unlocked mutex", `
func main() {
	var mu sync.Mutex
	mu.Unlock() //@a
}`, [{ do: "unlock", mu: "mu", at: "a" }]);

add("closing under a waiting select", `
func main() {
	a, b := make(chan int), make(chan int, 1) //@mk
	never := make(chan int) //@mk2
	go func() { //@go
		select { //@sel
		case a <- 1: //@ca
		case <-b: //@cb
		}
	}()
	close(a) //@c
	b <- 2 //@s
	<-never //@n
}`, [
  { do: "make", ch: "a", at: "mk" }, { do: "make", ch: "b", cap: 1, at: "mk" }, { do: "make", ch: "never", at: "mk2" },
  { do: "go", name: "w", at: "go", body: [{ do: "select", at: "sel", cases: [{ send: "a", value: 1, at: "ca" }, { recv: "b", at: "cb" }] }] },
  { do: "close", ch: "a", at: "c" }, { do: "send", ch: "b", value: 2, at: "s" }, { do: "recv", ch: "never", at: "n" },
]);
