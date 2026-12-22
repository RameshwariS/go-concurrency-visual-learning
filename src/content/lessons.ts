/** The full path, in order. `short` is the one-line version for lists, `lead` opens the lesson. */
export const lessons = [
  { slug: "goroutines", title: "Goroutines", short: "Do two things at once", lead: "Until now, your programs did one thing at a time. A goroutine lets them do several. Starting one is easy. The tricky part is knowing when it runs, and whether it gets to finish." },
  { slug: "waitgroup", title: "WaitGroup", short: "Wait until everything is finished", lead: "A WaitGroup counts the tasks that are still running, and lets you wait until there are none left. No more guessing how long they take." },
  { slug: "unbuffered-channels", title: "Unbuffered channels", short: "Hand a value over in person", lead: "Goroutines often need to give each other something. A channel is how they do it. This first kind can’t store anything, so both sides have to be there at the same time." },
  { slug: "buffered-channels", title: "Buffered channels", short: "Leave a few values for later", lead: "This kind of channel has room for a few values. You can leave one there and carry on, until the room runs out." },
  { slug: "close-and-range", title: "Close and range", short: "Say that nothing more is coming", lead: "Someone who receives can’t tell whether the sender is slow or finished. Closing the channel tells them." },
  { slug: "select", title: "Select", short: "Wait for whatever comes first", lead: "So far, a goroutine could wait for only one thing at a time. With select it can wait for several, and take the first one that arrives." },
  { slug: "races-and-mutex", title: "Race conditions and Mutex", short: "See an update disappear, then protect it", lead: "Two goroutines add 1 to the same number, and the result is 1. Here you can see where the other update went, and how a lock keeps it safe." },
  { slug: "deadlocks-and-leaks", title: "Deadlocks and leaks", short: "Find out who is waiting for whom", lead: "Sometimes everyone waits for each other, and the program stops with an error. Sometimes only one goroutine waits forever, and nobody tells you." },
  { slug: "worker-pool", title: "Worker pool", short: "Share many jobs between a few workers", lead: "You have a lot of work, but you don’t want to do all of it at once. So you start a few workers, and they share the jobs." },
  { slug: "pipeline", title: "Pipeline", short: "Pass values from stage to stage", lead: "Split a job into small steps, give each step its own goroutine, and connect them with channels. All the steps work at the same time." },
  { slug: "fan-out-fan-in", title: "Fan-out and fan-in", short: "Split the work, merge the results", lead: "When one step is too slow, let several goroutines share it. Then bring all of their results back together." },
  { slug: "context-cancellation", title: "Context cancellation", short: "Tell goroutines to stop", lead: "You started some goroutines, and now you don’t need them any more. A context is how you tell them." },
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
