import { Player } from "@/player/Player";
import { combinations, everySession, heights, loadSession, paramKey } from "@/player/session";
import { Rich } from "@/player/Rich";
import { scenarios, type ScenarioId } from "@/scenarios";
import type { Scenario, Scene } from "@/scenarios/types";
import type { GoProgram, Program } from "@/sim";
import { highlight, type CodeLines } from "./highlight";

/** Names to color as channels: what the parser found, or for hand-placed scenes, what is on the stage. */
const channelWords = (program: Program & Partial<Pick<GoProgram, "channelNames">>, scene: Scene) => program.channelNames ?? scene.things.map((t) => t.name);

/** Highlights the code for every setting at build time, then hands over to the interactive player. */
export async function Simulation({ id, look }: { id: ScenarioId; /** What to watch for, shown above the player. */ look?: string }) {
  const scenario: Scenario = scenarios[id];
  const code: Record<string, CodeLines> = {};
  for (const params of combinations(scenario)) {
    const { source, scene, program } = loadSession(scenario, params);
    code[paramKey(params)] = await highlight(source.code, channelWords(program, scene));
  }
  return (
    <>
      {look && <p className="mb-4 max-w-[78ch] text-[18px] leading-[1.55] text-pretty"><strong className="font-semibold">Watch for this:</strong> <Rich>{look}</Rich></p>}
      <Player id={id} code={code} size={heights(everySession(scenario))} />
    </>
  );
}
