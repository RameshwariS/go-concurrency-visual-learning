import { Player } from "@/player/Player";
import { combinations, everySession, heights, loadSession, paramKey, type Session } from "@/player/session";
import { Rich } from "@/player/Rich";
import { scenarios, type ScenarioId } from "@/scenarios";
import type { Scenario } from "@/scenarios/types";
import type { GoProgram, Program } from "@/sim";
import { highlight, type CodeLines } from "./highlight";

/** The program of a session with its colors. Channels are what the parser found, or for hand-placed scenes, what is on the stage. */
export function colored({ source, scene, program }: Pick<Session, "source" | "scene"> & { program: Program & Partial<Pick<GoProgram, "channelNames">> }) {
  return highlight(source.code, program.channelNames ?? scene.things.map((t) => t.name));
}

/** Highlights the code for every setting at build time, then hands over to the interactive player. */
export async function Simulation({ id, look }: { id: ScenarioId; /** What to watch for, shown above the player. */ look?: string }) {
  const scenario: Scenario = scenarios[id];
  const code: Record<string, CodeLines> = {};
  for (const params of combinations(scenario)) code[paramKey(params)] = await colored(loadSession(scenario, params));
  return (
    <div id={`watch-${id}`} className="sim">
      {look && <p className="read mb-4"><strong className="font-sans text-[0.95em] font-bold">Watch for this:</strong> <Rich>{look}</Rich></p>}
      <Player id={id} code={code} size={heights(everySession(scenario))} />
    </div>
  );
}
