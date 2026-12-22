import { Player } from "@/player/Player";
import { combinations, everySession, heights, loadSession, paramKey } from "@/player/session";
import { scenarios, type ScenarioId } from "@/scenarios";
import type { Scenario, Scene } from "@/scenarios/types";
import type { GoProgram, Program } from "@/sim";
import { highlight, type CodeLines } from "./highlight";

/** Names to color as channels: what the parser found, or for hand-placed scenes, what is on the stage. */
const channelWords = (program: Program & Partial<Pick<GoProgram, "channelNames">>, scene: Scene) => program.channelNames ?? scene.things.map((t) => t.name);

/** Highlights the code for every setting at build time, then hands over to the interactive player. */
export async function Simulation({ id }: { id: ScenarioId }) {
  const scenario: Scenario = scenarios[id];
  const code: Record<string, CodeLines> = {};
  for (const params of combinations(scenario)) {
    const { source, scene, program } = loadSession(scenario, params);
    code[paramKey(params)] = await highlight(source.code, channelWords(program, scene));
  }
  return <Player id={id} code={code} size={heights(everySession(scenario))} />;
}
