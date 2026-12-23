import { defaults, loadSession } from "@/player/session";
import { scenarios } from "@/scenarios";

/** The three programs on the first page: one that works, one that is wrong without an error, and one that gets stuck. */
export const featured = () => [
  { name: "Handoff", session: loadSession(scenarios.handoff, defaults(scenarios.handoff), "main") },
  { name: "Lost update", session: loadSession(scenarios.lost, {}, "lost") },
  { name: "Deadlock", session: loadSession(scenarios["two-locks"], defaults(scenarios["two-locks"])) },
];
