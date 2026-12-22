import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { combinations } from "@/player/session";
import { scenarios } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";
import { examples } from "@/sandbox/examples";
import { cases as rules } from "./conformance.cases";
import { programs } from "./conformance.programs";
import { endings, findRace, go as parse, run, sourceOf, type Outcome } from "./index";

/**
 * Compiles each case with the real Go toolchain, runs it many times, and checks
 * that everything Go does is something the engine says can happen.
 */
const go = (() => { try { return execFileSync("go", ["version"], { encoding: "utf8" }).trim(); } catch { return null; } })();
const RUNS = 40;
/** The race detector needs a C compiler as well. */
const canRace = !!go && (() => { try { return execFileSync("go", ["env", "CGO_ENABLED"], { encoding: "utf8" }).trim() === "1" && !!execFileSync("sh", ["-c", "command -v gcc || command -v clang"]).length; } catch { return false; } })();

/** The rule-by-rule programs, plus every program shown in a lesson. */
const cases = [
  ...rules,
  ...programs.map(({ name, code, steps }) => ({ name: `parsed: ${name}`, program: parse(code, steps) })),
  ...(Object.values(scenarios) as Scenario[]).flatMap((s) => combinations(s).map((p) => ({ name: `lesson: ${s.id} ${Object.values(p).join(" ")}`, program: s.build(p) }))),
  ...examples.map((e) => ({ name: `sandbox: ${e.name}`, program: parse(e.code) })),
];

const reasons = (trace: string) => [...trace.matchAll(/^goroutine \d+(?: gp=\S+ m=\S+(?: mp=\S+)?)? \[([^\],]+)/gm)].map((m) => m[1]).sort();
const signature = (output: string[], o: Outcome) =>
  JSON.stringify({ output, end: o.kind === "exit" ? "exit 0" : o.kind === "running" ? "never ends" : o.message, stuck: o.kind === "deadlock" ? reasons(o.trace) : [] });

describe.skipIf(!go)(`matches real Go (${go ?? "not installed"})`, () => {
  const dir = go ? mkdtempSync(join(tmpdir(), "sim-go-")) : "";
  beforeAll(() => {
    writeFileSync(join(dir, "go.mod"), "module sim\n\ngo 1.25\n");
    cases.forEach(({ program }, i) => {
      const { code } = sourceOf(program);
      const imports = ["context", "fmt", "sync", "time"].filter((p) => code.includes(`${p}.`)).map((p) => `import "${p}"\n`).join("");
      mkdirSync(join(dir, `c${i}`));
      writeFileSync(join(dir, `c${i}`, "main.go"), `package main\n\n${imports}\n${code}\n`);
    });
    mkdirSync(join(dir, "bin"));
    mkdirSync(join(dir, "race"));
    execFileSync("go", ["build", "-o", "bin/", "./..."], { cwd: dir, stdio: "pipe" });
    if (canRace) execFileSync("go", ["build", "-race", "-o", "race/", ...cases.flatMap((c, i) => (Object.keys(c.program.mem ?? {}).length ? [`./c${i}`] : []))], { cwd: dir, stdio: "pipe" });
  }, 60_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const once = (bin: string, procs: number, endless: boolean) => new Promise<string>((resolve, reject) =>
    execFile(bin, { timeout: endless ? 1000 : 5000, env: { ...process.env, GOMAXPROCS: String(procs) } }, (err, stdout, stderr) => {
      if (err?.killed) return endless ? resolve(JSON.stringify({ output: stdout.split("\n").filter(Boolean), end: "never ends", stuck: [] })) : reject(new Error("timed out"));
      const line = stderr.split("\n").find((l) => /^(panic|fatal error):/.test(l)) ?? "";
      resolve(JSON.stringify({
        output: stdout.split("\n").filter(Boolean),
        end: line.replace(/ \[recovered\].*$/, "") || "exit 0",
        stuck: line.includes("deadlock") ? reasons(stderr) : [],
      }));
    }));

  test.concurrent.each(cases.map((c, i) => ({ ...c, i })))("$name", async ({ program, i }) => {
    const endless = !!program.steps;
    if (endless) {
      // Real Go gets much further before it is stopped, so what the engine printed has to be how the real output begins.
      const { snapshots, outcome } = run(program);
      const begins = snapshots.at(-1)!.output;
      expect(outcome.kind).toBe("running");
      for (const s of await Promise.all([1, 4].map((procs) => once(join(dir, "bin", `c${i}`), procs, true)))) {
        const real = JSON.parse(s);
        expect(real.end).toBe("never ends");
        expect(real.output.slice(0, begins.length)).toEqual(begins);
      }
      return;
    }
    const possible = new Set(endings(program).endings.map((e) => signature(e.output, e.outcome)));
    const seen = new Set<string>();
    for (let n = 0; n < RUNS; n += 8) (await Promise.all(Array.from({ length: 8 }, (_, k) => once(join(dir, "bin", `c${i}`), k % 2 ? 1 : 4, endless)))).forEach((s) => seen.add(s));
    for (const s of seen) expect([...possible]).toContain(s);
  }, 60_000);

  const withMemory = cases.map((c, i) => ({ ...c, i })).filter((c) => Object.keys(c.program.mem ?? {}).length);
  test.skipIf(!canRace).concurrent.each(withMemory)("race detector agrees: $name", async ({ program, i }) => {
    const reports = await Promise.all(Array.from({ length: 12 }, () => new Promise<boolean>((resolve) => execFile(join(dir, "race", `c${i}`), { timeout: 5000 }, (_, __, stderr) => resolve(stderr.includes("DATA RACE"))))));
    expect(reports.some(Boolean)).toBe(!!findRace(program));
  }, 60_000);
});
