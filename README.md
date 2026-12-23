# Go Lanes

A website that shows beginners what goroutines, channels and locks actually do. Every goroutine gets its own lane, and you watch values move between them until the program finishes, races or gets stuck.

![The sandbox: a Go program on the left, its goroutines drawn as lanes on the right](docs/sandbox.png)

- **12 lessons**, from the first goroutine to context cancellation. You can step through every simulation, change it, and look at the other orders Go allows.
- **A sandbox** for your own programs. You decide which goroutine runs next, and it lists every way the program can end.
- **12 challenges**, one for each lesson. A solution only counts if it works in every order.

## Run it

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:3000>.

`npm run build` writes the finished site to `out/`. It’s all static files, so any web host can serve it. `npm run preview` shows that version on your own computer.

## How it works

The site doesn’t compile or run Go. It has its own small simulator, written in TypeScript, which reads a part of Go and follows the language’s rules one step at a time.

| Folder | What’s in it |
| --- | --- |
| `src/sim` | The simulator: reads Go, runs it step by step, tries all the orders, finds data races |
| `src/scenarios` | The programs shown in the lessons |
| `src/player` | Draws a run: lanes, code, captions and timeline |
| `src/content` | The text of the lessons, and your progress |
| `src/sandbox` | The editor, the examples and the challenges |
| `src/app` | The pages |

The simulator covers goroutines, channels, `select`, `sync.Mutex`, `sync.WaitGroup`, `context`, timers and everyday things such as loops, functions and `defer`. When it meets something else, it says so instead of guessing. The times it shows are simulated.

## Tests

```bash
npm test
```

If [Go](https://go.dev/dl/) is installed, the tests also compare the simulator with it:

- Every program in the lessons, the sandbox and the challenges is compiled and run 40 times. Whatever Go does has to be something the simulator says can happen.
- Programs that Go refuses have to be refused here too, on the same line.

Without Go, those tests are skipped. `npm run typecheck` checks the types.

## Add a challenge

Challenges live in `src/sandbox/challenges.ts`. Each one has a goal, a program with a problem, a hint and an answer. The tests make sure that the first version fails and that the answer works in every order.

## Credits

The gopher on the site is based on the [Go gopher](https://go.dev/blog/gopher) by Renée French, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
