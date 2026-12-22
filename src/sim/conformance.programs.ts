/** Programs that are only written as Go. The parser turns them into engine statements. */
export const programs: { name: string; code: string; steps?: number }[] = [
  { name: "sleeping goroutines finish in order of time", code: `
func main() {
	done := make(chan string)
	for _, ms := range []time.Duration{90, 60} {
		go func() {
			time.Sleep(ms * time.Millisecond)
			done <- "slow"
		}()
	}
	go func() {
		time.Sleep(30 * time.Millisecond)
		done <- "quick"
	}()
	for range 3 {
		fmt.Println(<-done)
	}
}` },
  { name: "a timeout wins or loses", code: `
func main() {
	slow, fast := make(chan int), make(chan int)
	go func() {
		time.Sleep(80 * time.Millisecond)
		slow <- 1
	}()
	go func() {
		time.Sleep(20 * time.Millisecond)
		fast <- 2
	}()
	for range 2 {
		select {
		case v := <-slow:
			fmt.Println("slow", v)
		case v := <-fast:
			fmt.Println("fast", v)
		case <-time.After(40 * time.Millisecond):
			fmt.Println("timeout")
		}
	}
}` },
  { name: "defers run last to first, also after return", code: `
func work(n int, wg *sync.WaitGroup) {
	defer wg.Done()
	defer fmt.Println("deferred", n)
	if n == 2 {
		return
	}
	fmt.Println("worked", n)
}

func main() {
	var wg sync.WaitGroup
	for i := range 2 {
		wg.Add(1)
		go work(i+1, &wg)
	}
	wg.Wait()
	fmt.Println("end")
}` },
  { name: "cancel stops a producer", code: `
func main() {
	ctx, cancel := context.WithCancel(context.Background())
	ch := make(chan int)
	var wg sync.WaitGroup
	wg.Go(func() {
		i := 0
		for {
			select {
			case <-ctx.Done():
				fmt.Println(ctx.Err())
				return
			case ch <- i:
				i++
			}
		}
	})
	fmt.Println(<-ch, <-ch)
	cancel()
	cancel()
	wg.Wait()
}` },
  { name: "a context that times out", code: `
func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel()
	work := make(chan string, 1)
	go func() {
		time.Sleep(90 * time.Millisecond)
		work <- "done"
	}()
	select {
	case r := <-work:
		fmt.Println(r)
	case <-ctx.Done():
		fmt.Println(ctx.Err())
	}
}` },
  { name: "canceling without listening leaves a goroutine stuck", code: `
func main() {
	ctx, cancel := context.WithCancel(context.Background())
	ch := make(chan int)
	var wg sync.WaitGroup
	wg.Go(func() {
		for i := range 3 {
			ch <- i
		}
		<-ctx.Done()
	})
	fmt.Println(<-ch)
	cancel()
	wg.Wait()
}` },
  { name: "a lost update", code: `
func main() {
	var wg sync.WaitGroup
	count := 0
	for range 2 {
		wg.Go(func() {
			count++
		})
	}
	wg.Wait()
	fmt.Println(count)
}` },
  { name: "break only leaves the select", steps: 60, code: `
func main() {
	done := make(chan bool)
	close(done)
	for {
		select {
		case <-done:
			break
		}
	}
}` },
  { name: "a labeled break leaves the loop", code: `
func main() {
	ch := make(chan int, 3)
	ch <- 1
	ch <- 2
	close(ch)
loop:
	for {
		select {
		case v, ok := <-ch:
			if !ok {
				break loop
			}
			fmt.Println(v)
		}
	}
	fmt.Println("left")
}` },
  { name: "continue, if and else in a range", code: `
func main() {
	ch := make(chan int)
	go func() {
		defer close(ch)
		for i := 1; i <= 4; i++ {
			ch <- i
		}
	}()
	sum := 0
	for v := range ch {
		if v%2 == 0 {
			continue
		} else if v > 2 {
			sum += v * 10
		} else {
			sum += v
		}
	}
	fmt.Println("sum", sum, sum > 3 && sum != 7)
}` },
  { name: "a worker pool with functions", code: `
func worker(jobs <-chan int, results chan<- int) {
	for j := range jobs {
		results <- j * j
	}
}

func main() {
	jobs := make(chan int, 3)
	results := make(chan int, 3)
	for range 2 {
		go worker(jobs, results)
	}
	for j := range 3 {
		jobs <- j + 1
	}
	close(jobs)
	sum := 0
	for range 3 {
		sum += <-results
	}
	fmt.Println(sum)
}` },
  { name: "a non-blocking receive", code: `
func main() {
	ch := make(chan int)
	go func() {
		ch <- 1
	}()
	select {
	case v := <-ch:
		fmt.Println("got", v)
	default:
		fmt.Println("nothing yet")
	}
}` },
  { name: "a deferred call gets its values right away", code: `
func main() {
	x := 1
	defer fmt.Println("deferred", x)
	x = 2
	fmt.Println("now", x)
}` },
  { name: "a defer that is never reached does not run", code: `
func main() {
	x := 1
	if x == 1 {
		fmt.Println("early")
		return
	}
	defer fmt.Println("late")
}` },
  { name: "a defer in a branch that is not taken does not run", code: `
func main() {
	x := 1
	if x == 2 {
		defer fmt.Println("no")
	}
	fmt.Println("yes")
}` },
  { name: "a deferred func sees the latest value, but its arguments are fixed", code: `
func main() {
	x := 1
	defer func() { fmt.Println("end", x) }()
	x = 5
	defer func(n int) { fmt.Println("arg", n) }(x)
	x = 9
}` },
  { name: "a defer runs when its own function ends", code: `
func work(mu *sync.Mutex, n int) {
	mu.Lock()
	defer mu.Unlock()
	fmt.Println("work", n)
}

func main() {
	var mu sync.Mutex
	for i := range 3 {
		work(&mu, i)
	}
}` },
  { name: "every round of a loop can make its own channel", code: `
func main() {
	for i := range 2 {
		done := make(chan int)
		go func() { done <- i }()
		fmt.Println(<-done)
	}
}` },
  { name: "every round of a loop can make its own WaitGroup", code: `
func main() {
	for i := range 2 {
		var wg sync.WaitGroup
		wg.Go(func() { fmt.Println(i) })
		wg.Wait()
	}
}` },
  { name: "every round of a loop can make its own context", code: `
func main() {
	for i := range 2 {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
		<-ctx.Done()
		cancel()
		fmt.Println(i, ctx.Err())
	}
}` },
  { name: "numbers with a decimal point keep their fraction", code: `
func main() {
	x := 3.0
	fmt.Println(x / 2)
}` },
  { name: "numbers can be converted", code: `
func main() {
	x := 7
	f := float64(x) / 2
	fmt.Println(f, int(f), int(1500*time.Millisecond))
}` },
  { name: "Printf fills in its placeholders", code: `
func main() {
	n, s, ok, f := 3, "hi", true, 1.5
	fmt.Printf("%d %s %t %v %q %.2f %5d|%-5s|%03d %%\\n", n, s, ok, f, s, f, n, s, n)
}` },
  { name: "Sprintf and Sprint make text", code: `
func main() {
	s := fmt.Sprintf("got %d", 3)
	fmt.Println(s, fmt.Sprint(1, 2, "a", 3))
}` },
  { name: "lengths of time are printed with their unit", code: `
func main() {
	d := 90 * time.Second
	fmt.Println(d, 1500*time.Millisecond, 2*time.Hour, time.Duration(5), 250*time.Microsecond, d/2, d+time.Second)
	for _, ms := range []time.Duration{90, 60} {
		fmt.Println(ms*time.Millisecond)
	}
}` },
  { name: "constants fit where they are used", code: `
const n = 3

const (
	gap  = 20 * time.Millisecond
	name = "x"
)

func main() {
	var f float64 = n
	fmt.Println(n, gap, name, f/2)
	time.Sleep(gap)
}` },
  { name: "a switch takes one case, and break and continue work inside it", code: `
func main() {
	for i := range 5 {
		switch i {
		case 0, 1:
			fmt.Println("low")
		case 3:
			continue
		default:
			if i == 4 {
				break
			}
			fmt.Println("other", i)
		}
		fmt.Println("after", i)
	}
}` },
  { name: "a switch without a value takes the first true case", code: `
func main() {
	x := 7
	switch {
	case x > 5:
		fmt.Println("big")
	case x > 3:
		fmt.Println("mid")
	}
}` },
  { name: "a label breaks out of a loop from inside a switch", code: `
func main() {
loop:
	for i := 0; ; i++ {
		switch {
		case i == 3:
			break loop
		}
		fmt.Println(i)
	}
}` },
  { name: "functions can be called and return values", code: `
func double(n int) int {
	return n * 2
}

func say(s string, n int) {
	if n > 5 {
		fmt.Println("many")
		return
	}
	fmt.Println(s, n)
}

func main() {
	x := double(double(2))
	say("x", x)
	say("one", 1)
	fmt.Println(double(4) + 1)
}` },
  { name: "a generator returns the channel it fills", code: `
func gen(nums ...int) <-chan int {
	out := make(chan int)
	go func() {
		defer close(out)
		for _, n := range nums {
			out <- n
		}
	}()
	return out
}

func square(in <-chan int) <-chan int {
	out := make(chan int)
	go func() {
		defer close(out)
		for n := range in {
			out <- n * n
		}
	}()
	return out
}

func main() {
	for v := range square(gen(2, 3)) {
		fmt.Println(v)
	}
}` },
  { name: "two calls of one function make two channels", code: `
func gen() chan int {
	ch := make(chan int, 1)
	ch <- 1
	return ch
}

func main() {
	a := gen()
	b := gen()
	fmt.Println(<-a + <-b)
}` },
  { name: "a func in a variable can be called and started", code: `
func main() {
	work := func(n int) int {
		return n + 1
	}
	ch := make(chan int)
	send := func(n int) {
		ch <- work(n)
	}
	go send(1)
	fmt.Println(<-ch)
	go send(2)
	fmt.Println(<-ch)
}` },
  { name: "goroutines share variables outside main", code: `
var mu sync.Mutex
var wg sync.WaitGroup
var count int
var ch = make(chan int, 2)

func add() {
	defer wg.Done()
	mu.Lock()
	count++
	mu.Unlock()
	ch <- 1
}

func main() {
	wg.Add(2)
	go add()
	go add()
	wg.Wait()
	fmt.Println(count, len(ch), cap(ch))
}` },
  { name: "len and cap look into a buffer", code: `
func main() {
	ch := make(chan int, 3)
	ch <- 1
	ch <- 2
	fmt.Println(len(ch), cap(ch))
	for len(ch) > 0 {
		fmt.Println(<-ch)
	}
}` },
  { name: "lists have numbered items", code: `
func main() {
	names := []string{"ann", "bob"}
	for i := range names {
		fmt.Println(i, names[i], len(names))
	}
}` },
  { name: "v, ok := can use ok again", code: `
func main() {
	ch := make(chan int, 2)
	ch <- 1
	close(ch)
	a, ok := <-ch
	fmt.Println(a, ok)
	b, ok := <-ch
	fmt.Println(b, ok)
}` },
  { name: "two names for one channel", code: `
func main() {
	a := make(chan int, 1)
	b := a
	b <- 4
	fmt.Println(<-a)
}` },
  { name: "an empty struct can be sent", code: `
func main() {
	done := make(chan struct{})
	go func() { done <- struct{}{} }()
	fmt.Println(<-done)
}` },
  { name: "a closed channel gives the zero value of its type", code: `
func main() {
	s := make(chan string)
	close(s)
	b := make(chan bool)
	close(b)
	fmt.Printf("%q %v\\n", <-s, <-b)
}` },
  { name: "err says how a context ended", code: `
func main() {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := ctx.Err(); err != nil {
		fmt.Println("stopped:", err)
	}
}` },
];
