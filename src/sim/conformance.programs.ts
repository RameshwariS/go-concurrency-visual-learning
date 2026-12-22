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
];
