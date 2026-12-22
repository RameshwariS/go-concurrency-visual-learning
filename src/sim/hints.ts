/** Help for words the simulator doesn't know: what the learner probably meant, or what to use instead. */

/** How many letters have to change to turn one word into the other. Two swapped letters count as one change. */
function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/** The closest known word, if it is close enough to be a typing mistake. */
export function nearest(word: string, known: Iterable<string>): string | undefined {
  let best: [number, string] | undefined;
  for (const k of new Set(known)) {
    if (k === word) continue;
    const n = k.toLowerCase() === word.toLowerCase() ? 0 : distance(word, k);
    if (n <= (Math.min(word.length, k.length) < 4 ? 1 : 2) && n < Math.min(word.length, k.length) && (!best || n < best[0])) best = [n, k];
  }
  return best?.[1];
}

export const KNOWN: Record<string, string[]> = {
  fmt: ["Println", "Printf", "Sprintf", "Sprint"],
  time: ["Sleep", "After", "Duration", "Nanosecond", "Microsecond", "Millisecond", "Second", "Minute", "Hour"],
  sync: ["WaitGroup", "Mutex"],
  context: ["Background", "TODO", "WithCancel", "WithTimeout", "Context", "CancelFunc"],
};

const INSTEAD: [RegExp, string][] = [
  [/^sync\.RWMutex$/, "The sandbox doesn’t have `sync.RWMutex`. Use a `sync.Mutex` instead. It keeps readers out too, so it’s just as safe."],
  [/^sync\.Once$/, "The sandbox doesn’t have `sync.Once`. Do the work once before you start the goroutines."],
  [/^(sync\.\w+|errgroup\.\w+)$/, "From the `sync` package, the sandbox only knows `sync.WaitGroup` and `sync.Mutex`."],
  [/^atomic\./, "The sandbox doesn’t have the `atomic` package. Put `Lock` and `Unlock` of a `sync.Mutex` around the change instead."],
  [/^time\.(NewTicker|Tick|NewTimer|AfterFunc)$/, "The sandbox doesn’t have tickers and timers. Use `time.Sleep` in a loop, or `time.After` in a `select`."],
  [/^time\.(Now|Since)$/, "There is no real clock here. Simulated time only moves when every goroutine is waiting, and the picture shows it."],
  [/^rand\./, "There are no random numbers here. You can decide who runs next yourself."],
  [/^fmt\.Print$/, "The sandbox shows whole lines, so use `fmt.Println`."],
  [/^context\.(WithDeadline|WithValue)$/, "From the `context` package, the sandbox only knows `WithCancel` and `WithTimeout`."],
  [/^(append|copy|delete|new|panic|recover|clear|min|max)$/, "The sandbox doesn’t have `$`. It only knows the part of Go that these lessons are about."],
];
/** What to do when Go knows this name, but the sandbox doesn't. */
export function instead(name: string): string | undefined {
  const hit = INSTEAD.find(([r]) => r.test(name));
  if (hit) return hit[1].replace("$", name);
  const [pkg] = name.split(".");
  if (/^(os|io|log|net|http|strings|strconv|errors|math|sort|slices|maps|runtime|bufio|json|bytes|regexp)$/.test(pkg) && name.includes(".")) return `The sandbox doesn’t have the \`${pkg}\` package. It knows \`fmt\`, \`sync\`, \`time\` and \`context\`.`;
}
