import type { Rule } from "@/player/rules";
import type { Goroutine, Label, Plan, Program, SimEvent, Snapshot, Trail } from "@/sim";

export type Params = Record<string, string>;

export interface Control {
  id: string;
  legend: string;
  options: { value: string; label: string }[];
  /** The value to start with. The first option when left out. */
  start?: string;
}

/** Where things sit on the stage. `x` runs from 0 to 1. */
export interface Lane {
  goroutine: string;
  /** Index into the goroutine palette. */
  color: number;
  row: number;
  /** Set when another lane starts this one. */
  from?: { goroutine: string; at: Label };
  stations: { at: Label; x: number; text?: string }[];
  /** Set when a lane further down runs the same code, so its labels cover both. */
  unlabeled?: boolean;
}

/** Something goroutines share. It stays still, in the gap below row `gap`. */
export interface Thing {
  kind: "chan" | "mutex" | "wg" | "mem";
  name: string;
  x: number;
  gap: number;
  label?: "left" | "right";
  role?: "ctx" | "timer";
  /** Which way values go through a buffer. */
  flow?: "up" | "down";
}

export interface Scene {
  lanes: Lane[];
  things: Thing[];
  /** Shown on the lower row when nobody is there. */
  empty?: string;
  /** Explains the loop once a deadlock is drawn. */
  cycle?: string[];
}

export interface Question {
  id: string;
  /** Playback stops after the first event of this type, or the first one the function accepts. */
  after: SimEvent["type"] | ((e: SimEvent, snap: Snapshot) => boolean);
  ask: string;
  options: { text: string; why: string; correct?: boolean }[];
}

export interface Telling {
  event: SimEvent;
  snap: Snapshot;
  params: Params;
  name: (id: number) => string;
  who: Goroutine | undefined;
}

export interface RunOption {
  key: string;
  label: string;
  plan?: Plan;
  pickCase?: (ready: number[]) => number;
  /** Leaves the option out for some settings. */
  when?: (p: Params) => boolean;
}

export interface Scenario {
  id: string;
  title: string;
  controls: Control[];
  build: (p: Params) => Program;
  /** Worked out from the program when left out. */
  scene?: (p: Params) => Scene;
  /**
   * Orderings the learner can switch between. Either `key` groups everything Go allows,
   * or each option says with a `plan` who runs when.
   */
  runs?: { legend: string; key?: (t: Trail) => string; options: RunOption[] };
  /** Words to add to a scene that was worked out from the program. */
  notes?: (p: Params) => Pick<Scene, "empty" | "cycle">;
  /** Shows the two sides of a handoff meeting as a step of its own. Later lessons go straight to the value crossing. */
  meets?: boolean;
  /** Who runs when, for a program with a single run to show. */
  plan?: Plan;
  question?: (p: Params, runKey: string) => Question | undefined;
  /** Text for a step, when the general wording is not good enough. */
  say?: (t: Telling) => string | undefined;
  /** The rules this program is a good example of. They are shown the first time they come up. */
  explains?: Rule[];
}
