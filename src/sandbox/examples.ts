/** Programs to start from. Each one can end in more than one way, or hides something worth finding. */
export const examples: { name: string; code: string }[] = [
  { name: "Two senders", code: `func main() {
	ch := make(chan string)

	go func() { // ann
		ch <- "hi from ann"
	}()
	go func() { // bob
		ch <- "hi from bob"
	}()

	fmt.Println(<-ch)
	fmt.Println(<-ch)
}` },
  { name: "Three philosophers", code: `func main() {
	var fork1, fork2, fork3 sync.Mutex
	var wg sync.WaitGroup

	wg.Go(func() { // ann
		fork1.Lock()
		fork2.Lock()
		fmt.Println("ann eats")
		fork2.Unlock()
		fork1.Unlock()
	})
	wg.Go(func() { // bob
		fork2.Lock()
		fork3.Lock()
		fmt.Println("bob eats")
		fork3.Unlock()
		fork2.Unlock()
	})
	wg.Go(func() { // cy
		fork3.Lock()
		fork1.Lock()
		fmt.Println("cy eats")
		fork1.Unlock()
		fork3.Unlock()
	})

	wg.Wait()
}` },
  { name: "Lost update", code: `func main() {
	count := 0
	var wg sync.WaitGroup

	for range 2 {
		wg.Go(func() { // add #
			count++
		})
	}

	wg.Wait()
	fmt.Println(count)
}` },
  { name: "Ping-pong", code: `func main() {
	ball := make(chan int)

	go func() { // ann
		for n := range ball {
			ball <- n + 1
		}
	}()

	ball <- 1
	for n := range ball {
		if n > 5 {
			fmt.Println("done at", n)
			return
		}
		ball <- n + 1
	}
}` },
  { name: "Worker pool", code: `func worker(jobs chan int, results chan int) {
	for n := range jobs {
		results <- n * n
	}
}

func main() {
	jobs := make(chan int)
	results := make(chan int, 3)

	for range 2 {
		go worker(jobs, results)
	}

	for i := range 3 {
		jobs <- i + 1
	}
	close(jobs)

	for range 3 {
		fmt.Println(<-results)
	}
}` },
  { name: "Timeout", code: `func main() {
	answer := make(chan string)

	go func() { // slow
		time.Sleep(80 * time.Millisecond)
		answer <- "found it"
	}()

	select {
	case a := <-answer:
		fmt.Println(a)
	case <-time.After(50 * time.Millisecond):
		fmt.Println("gave up")
	}
}` },
];
