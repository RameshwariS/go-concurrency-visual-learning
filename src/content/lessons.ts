/** The full path, in order. `short` is the one-line version for lists, `lead` opens the lesson. */
export const lessons = [
  { slug: "goroutines", title: "Goroutines", short: "Start work without waiting for it", lead: "A goroutine is a function that runs alongside the rest of your program. Starting one takes two letters. Knowing when it runs, and whether it finishes, is the hard part." },
  { slug: "waitgroup", title: "WaitGroup", short: "Wait until every task is done", lead: "A WaitGroup counts the tasks that are still running and lets you wait until there are none left. No guessing how long they take." },
  { slug: "unbuffered-channels", title: "Unbuffered channels", short: "Hand a value over in person", lead: "An unbuffered channel can’t hold a value. A send and a receive have to happen together, so whichever goroutine gets there first waits for the other." },
  { slug: "buffered-channels", title: "Buffered channels", short: "Leave a few values for later", lead: "A buffered channel has room for a fixed number of values. A sender can leave one there and move on, until the room runs out." },
  { slug: "close-and-range", title: "Close and range", short: "Say that nothing more is coming", lead: "A receiver can’t tell a slow sender from one that is finished. Closing the channel tells it." },
  { slug: "select", title: "Select", short: "Wait for whatever comes first", lead: "A goroutine often has more than one thing to wait for: a result, a time limit, a signal to stop. With select it can wait for all of them at once." },
  { slug: "races-and-mutex", title: "Race conditions and Mutex", short: "See an update disappear, then protect it", lead: "Two goroutines add 1 to the same number, and the result is 1. Here you can see where the other update went, and how a lock keeps it." },
  { slug: "deadlocks-and-leaks", title: "Deadlocks and leaks", short: "Find out who is waiting for whom", lead: "Sometimes everyone waits and the program stops with an error. Sometimes only one goroutine waits forever, and nobody tells you." },
  { slug: "worker-pool", title: "Worker pool", short: "Share many jobs between a few workers", lead: "When there is more work than you want to run at once, start a few workers and let them take jobs from the same channel." },
  { slug: "pipeline", title: "Pipeline", short: "Pass values from stage to stage", lead: "Split a job into stages, give each one a goroutine, and connect them with channels. All the stages work at the same time." },
  { slug: "fan-out-fan-in", title: "Fan-out and fan-in", short: "Split the work, merge the results", lead: "Several goroutines read from one channel to share the work. Then they all send to one channel, so that somebody can collect the results." },
  { slug: "context-cancellation", title: "Context cancellation", short: "Tell goroutines to stop", lead: "Goroutines don’t stop because you’ve lost interest in them. A context is how you let them know." },
] as const satisfies readonly { slug: string; title: string; short: string; lead: string }[];

/** The four parts of the path. `to` is the number of the last lesson in each. */
export const parts = [
  { title: "Start work, then wait for it", from: 1, to: 2 },
  { title: "Pass values between goroutines", from: 3, to: 6 },
  { title: "See what goes wrong", from: 7, to: 8 },
  { title: "Put it all together", from: 9, to: 12 },
] as const;

export type LessonSlug = (typeof lessons)[number]["slug"];

export const pages: Record<LessonSlug, () => Promise<{ default: React.ComponentType }>> = {
  goroutines: () => import("./lessons/goroutines.mdx"),
  waitgroup: () => import("./lessons/waitgroup.mdx"),
  "unbuffered-channels": () => import("./lessons/unbuffered-channels.mdx"),
  "buffered-channels": () => import("./lessons/buffered-channels.mdx"),
  "close-and-range": () => import("./lessons/close-and-range.mdx"),
  select: () => import("./lessons/select.mdx"),
  "races-and-mutex": () => import("./lessons/races-and-mutex.mdx"),
  "deadlocks-and-leaks": () => import("./lessons/deadlocks-and-leaks.mdx"),
  "worker-pool": () => import("./lessons/worker-pool.mdx"),
  pipeline: () => import("./lessons/pipeline.mdx"),
  "fan-out-fan-in": () => import("./lessons/fan-out-fan-in.mdx"),
  "context-cancellation": () => import("./lessons/context-cancellation.mdx"),
};
