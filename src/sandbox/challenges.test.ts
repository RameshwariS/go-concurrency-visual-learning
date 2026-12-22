import { describe, expect, test } from "vitest";
import { lessons } from "@/content/lessons";
import { challenges, judge } from "./challenges";
import { wholeFile } from "./link";
import { isProblem, open, read, survey } from "./open";

const verdict = (id: string, code: string) => {
  const program = read(code);
  if (isProblem(program)) throw new Error(`${program.line}: ${program.message}`);
  const session = open(program);
  if (isProblem(session)) throw new Error(session.message);
  return judge(challenges.find((c) => c.id === id)!, session, survey(program));
};
const start = (id: string) => challenges.find((c) => c.id === id)!.code;

test("there is one challenge for each lesson, in the same order", () => {
  expect(challenges.map((c) => c.lesson)).toEqual(lessons.map((l) => l.slug));
  expect(new Set(challenges.map((c) => c.id)).size).toBe(challenges.length);
});

describe("the first version is not good enough yet, and says why", () => {
  test.each([
    ["wait", "It can still print nothing."],
    ["count", "It can still print `all done`, then `task 0`, then `task 1`."],
    ["meet", "Whoever runs first, it ends in a deadlock."],
    ["room", "Whoever runs first, it ends in a deadlock."],
    ["close", "Whoever runs first, it ends in a deadlock."],
    ["timeout", "It prints `found it`."],
    ["both", "It can still print `1`."],
    ["locks", "It can still end in a deadlock."],
    ["share", "It still takes 60 ms."],
    ["stage", "It prints `1`, then `2`, then `3`."],
    ["merge", "Whoever runs first, it ends in a deadlock."],
    ["stop", "The counter can still be running when `main` ends."],
  ])("%s", (id, says) => {
    const v = verdict(id, start(id));
    expect(v.done).toBe(false);
    if (id === "count") expect(v.says).toMatch(/^It can still print|isn’t always the last line/); else expect(v.says).toBe(says);
  });
});

describe("the answer works in every order", () => {
  test.each(challenges.map((c) => [c.id, c.answer]))("%s", (id, answer) => { expect(verdict(id, answer)).toEqual({ done: true, says: expect.stringContaining("Solved") }); });
});

describe("other ways to do it", () => {
  test.each([
    ["wait", "a WaitGroup", start("wait").replace("go func() { // worker", "var wg sync.WaitGroup\n\twg.Go(func() { // worker").replace("\t}()", "\t})\n\twg.Wait()")],
    ["count", "wg.Go", "func main() {\n\tvar wg sync.WaitGroup\n\tfor i := range 2 {\n\t\twg.Go(func() { fmt.Println(\"task\", i) })\n\t}\n\twg.Wait()\n\tfmt.Println(\"all done\")\n}"],
    ["both", "a channel instead of a lock", "func main() {\n\tch := make(chan int)\n\tfor range 2 {\n\t\tgo func() { ch <- 1 }()\n\t}\n\tcount := 0\n\tfor range 2 {\n\t\tcount += <-ch\n\t}\n\tfmt.Println(count)\n}"],
    ["timeout", "a context", start("timeout").replace("\tfmt.Println(<-answer)", "\tctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)\n\tdefer cancel()\n\tselect {\n\tcase a := <-answer:\n\t\tfmt.Println(a)\n\tcase <-ctx.Done():\n\t\tfmt.Println(\"too slow\")\n\t}")],
    ["stop", "a channel that is closed", challenges.find((c) => c.id === "stop")!.answer.replace("ctx, cancel := context.WithCancel(context.Background())", "stop := make(chan bool)").replace("<-ctx.Done()", "<-stop").replace("cancel()", "close(stop)")],
    ["locks", "one lock around everything", start("locks").replaceAll("\t\tpen.Lock()\n\t\tpaper.Lock()", "\t\tpen.Lock()\n\t\tpaper.Lock()").replace("var pen, paper sync.Mutex", "var pen, paper, desk sync.Mutex").replace("\t\tpen.Lock()\n\t\tpaper.Lock()", "\t\tdesk.Lock()\n\t\tpen.Lock()\n\t\tpaper.Lock()").replace("\t\tpaper.Unlock()\n\t\tpen.Unlock()", "\t\tpaper.Unlock()\n\t\tpen.Unlock()\n\t\tdesk.Unlock()").replace("\t\tpaper.Lock()\n\t\tpen.Lock()", "\t\tdesk.Lock()\n\t\tpaper.Lock()\n\t\tpen.Lock()").replace("\t\tpen.Unlock()\n\t\tpaper.Unlock()", "\t\tpen.Unlock()\n\t\tpaper.Unlock()\n\t\tdesk.Unlock()")],
  ])("%s with %s", (id, _, code) => { expect(verdict(id, code)).toMatchObject({ done: true }); });
});

describe("shortcuts don’t count", () => {
  test.each([
    ["wait", "func main() {\n\tfmt.Println(\"hello\")\n}", /Keep the worker/],
    ["wait", start("wait").replace(/\n}$/, "\n\ttime.Sleep(time.Second)\n}"), /only hopes/],
    ["meet", start("meet").replace("chan string", "chan string, 1"), /without a buffer/],
    ["room", "func main() {\n\tfmt.Println(1)\n\tfmt.Println(2)\n\tfmt.Println(3)\n}", /wait in the channel/],
    ["both", "func main() {\n\tfmt.Println(2)\n}", /Keep both/],
    ["both", start("both").replace("fmt.Println(count)", "_ = count\n\tfmt.Println(2)"), /data race on `count`/],
    ["share", start("share").replaceAll("30 *", "10 *"), /has to take 30 ms/],
    ["share", start("share").replace("go worker(jobs, results)", "for range 1 {\n\t\tgo worker(jobs, results)\n\t}"), /still takes 60 ms/],
    ["timeout", "func main() {\n\tfmt.Println(\"too slow\")\n}", /slow goroutine/],
    ["merge", start("merge").replace("chan int", "chan int, 2"), /without a buffer/],
  ])("%s %#", (id, code, says) => {
    const v = verdict(id, code);
    expect(v.done).toBe(false);
    expect(v.says).toMatch(says);
  });
});

test("a whole file has the imports it needs, and only those", () => {
  expect(wholeFile("func main() {\n\t// sync.Mutex\n\tfmt.Println(\"time.Sleep\")\n}\n")).toBe("package main\n\nimport \"fmt\"\n\nfunc main() {\n\t// sync.Mutex\n\tfmt.Println(\"time.Sleep\")\n}\n");
  expect(wholeFile("func main() {\n\ttime.Sleep(1)\n\tfmt.Println()\n}")).toContain("import (\n\t\"fmt\"\n\t\"time\"\n)");
  expect(wholeFile("package main\n\nfunc main() {\n}")).toBe("package main\n\nfunc main() {\n}\n");
});
