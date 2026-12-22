/**
 * Programs that Go refuses, so the sandbox has to refuse them too. `line` is where both of them say the mistake is.
 * It is left out for copied locks: `go vet` reports the function, and the sandbox reports the call.
 */
export const refusals: { name: string; line?: number; code: string }[] = [
  { name: "text in a channel of numbers", line: 3, code: `
func main() {
	ch := make(chan int, 1)
	ch <- "a"
}` },
  { name: "text in a number variable", line: 3, code: `
func main() {
	x := 1
	x = "a"
	fmt.Println(x)
}` },
  { name: "text plus a number", line: 2, code: `
func main() {
	fmt.Println("n" + 1)
}` },
  { name: "comparing text with a number", line: 3, code: `
func main() {
	x := 1
	fmt.Println(x == "a")
}` },
  { name: "a number as a condition", line: 3, code: `
func main() {
	x := 1
	if x {
		fmt.Println("x")
	}
}` },
  { name: "a fraction in an int", line: 2, code: `
func main() {
	var x int = 1.5
	fmt.Println(x)
}` },
  { name: "the wrong type for a parameter", line: 6, code: `
func f(n int) {
	fmt.Println(n)
}

func main() {
	go f("a")
	time.Sleep(time.Second)
}` },
  { name: "receiving from a send-only channel", line: 2, code: `
func f(ch chan<- int) {
	<-ch
}

func main() {
	ch := make(chan int)
	go f(ch)
	ch <- 1
}` },
  { name: "sending on a receive-only channel", line: 2, code: `
func f(ch <-chan int) {
	ch <- 1
}

func main() {
	ch := make(chan int)
	go f(ch)
	<-ch
}` },
  { name: "closing a receive-only channel", line: 2, code: `
func f(ch <-chan int) {
	close(ch)
}

func main() {
	ch := make(chan int)
	go f(ch)
	<-ch
}` },
  { name: "range over a send-only channel", line: 3, code: `
func main() {
	var ch chan<- int = make(chan int)
	for v := range ch {
		fmt.Println(v)
	}
}` },
  { name: "a channel of another type", line: 7, code: `
func f(ch chan string) {
	ch <- "a"
}

func main() {
	ch := make(chan int)
	go f(ch)
	<-ch
}` },
  { name: ":= for a name that exists", line: 3, code: `
func main() {
	x := 1
	x := 2
	fmt.Println(x)
}` },
  { name: "a copied WaitGroup", code: `
func f(wg sync.WaitGroup) {
	wg.Done()
}

func main() {
	var wg sync.WaitGroup
	wg.Add(1)
	go f(wg)
	wg.Wait()
}` },
  { name: "a copied Mutex", code: `
func f(mu sync.Mutex) {
	mu.Lock()
}

func main() {
	var mu sync.Mutex
	mu.Lock()
	go f(mu)
	time.Sleep(time.Second)
}` },
  { name: "a WaitGroup where a pointer is wanted", line: 8, code: `
func f(wg *sync.WaitGroup) {
	wg.Done()
}

func main() {
	var wg sync.WaitGroup
	wg.Add(1)
	go f(wg)
	wg.Wait()
}` },
  { name: "a number times a length of time", line: 3, code: `
func main() {
	n := 5
	time.Sleep(n * time.Millisecond)
}` },
  { name: "an unused variable in a function nobody calls", line: 2, code: `
func f() {
	x := 1
}

func main() {
	fmt.Println(2)
}` },
  { name: "a brace on its own line", line: 2, code: `
func main()
{
	fmt.Println("x")
}` },
  { name: "a missing comma", line: 2, code: `
func main() {
	fmt.Println("a" "b")
}` },
  { name: "a path without a return", line: 5, code: `
func f(n int) int {
	if n > 1 {
		return 1
	}
}

func main() {
	fmt.Println(f(1))
}` },
  { name: "a value from a function that returns nothing", line: 2, code: `
func f() {
	return 1
}

func main() {
	f()
}` },
  { name: "changing a constant", line: 3, code: `
func main() {
	const n = 1
	n = 2
	fmt.Println(n)
}` },
  { name: "an int divided by a fraction", line: 2, code: `
func f(n int) int {
	return n / 2.5
}

func main() {
	fmt.Println(f(1))
}` },
  { name: "too many values in a call", line: 6, code: `
func f(n int) {
	fmt.Println(n)
}

func main() {
	f(1, 2)
}` },
  { name: "using a result that does not exist", line: 4, code: `
func f() {}

func main() {
	x := f()
	fmt.Println(x)
}` },
  { name: "++ on text", line: 3, code: `
func main() {
	s := "a"
	s++
	fmt.Println(s)
}` },
  { name: "! on a number", line: 3, code: `
func main() {
	x := 3
	if !x {
		fmt.Println(1)
	}
}` },
  { name: "a case of another type", line: 3, code: `
func main() {
	switch 1 {
	case "a":
	}
}` },
  { name: "an unused variable in a func", line: 3, code: `
func main() {
	f := func() {
		x := 1
	}
	f()
}` },
  { name: "an unused WaitGroup", line: 2, code: `
func main() {
	var wg sync.WaitGroup
}` },
  { name: "a name that does not exist", line: 2, code: `
func main() {
	fmt.Println(y)
}` },
];
