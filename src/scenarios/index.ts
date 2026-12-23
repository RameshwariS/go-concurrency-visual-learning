import type { Scenario } from "./types";
import { buffer, overflow } from "./buffered";
import { badClose, closing, commaOk } from "./closing";
import { hello, order, sleepy } from "./goroutines";
import { cancel, deadline, deaf } from "./context";
import { doubleClose, fan } from "./fan";
import { brokenPipe, pipeline } from "./pipeline";
import { pool, results } from "./pool";
import { halfLock, locked, lost } from "./races";
import { leak, twoLocks } from "./stuck";
import { deafBreak, either, tie, timeout } from "./select";
import { carrot, handoff, mistake, promise } from "./unbuffered";
import { counter, lateAdd } from "./waitgroup";

export const scenarios = {
  hello, order, sleepy,
  counter, "late-add": lateAdd,
  carrot, handoff, promise, mistake,
  buffer, overflow,
  closing, "comma-ok": commaOk, "bad-close": badClose,
  either, tie, timeout, "deaf-break": deafBreak,
  lost, locked, "half-lock": halfLock,
  "two-locks": twoLocks, leak,
  pool, results,
  pipeline, "broken-pipe": brokenPipe,
  fan, "double-close": doubleClose,
  cancel, deadline, deaf,
} satisfies Record<string, Scenario>;
export type ScenarioId = keyof typeof scenarios;
