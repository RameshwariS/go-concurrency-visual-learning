import { hue, SHAPES } from "@/player/shapes";
import { scenarios } from "@/scenarios";
import { endings } from "@/sim";

/** Every order in which the three goroutines of the first lesson can print, worked out by the engine. */
const orders = endings(scenarios.order.build({})).endings.map((e) => e.output.map(Number)).sort((a, b) => a.join().localeCompare(b.join()));

/** Six recordings. Each goroutine keeps its row, and its block moves to the moment it prints. */
export function Orders() {
  return (
    <ol className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3">
      {orders.map((order) => (
        <li key={order.join()}>
          <span className="sr-only">{order.map((i) => `goroutine ${i + 1}`).join(", then ")}</span>
          <svg viewBox="0 0 186 78" className="block w-full" aria-hidden="true">
            <path d="M0 13H186M0 39H186M0 65H186" stroke="var(--color-line)" strokeWidth="2" />
            {order.map((i, at) => (
              <g key={i} style={hue(i + 1)} transform={`translate(${at * 62 + 31} ${i * 26 + 13})`}>
                <rect x="-29" y="-10" width="58" height="20" rx="2" fill="var(--c)" />
                <path d={SHAPES[i + 1]} fill="var(--color-on)" />
              </g>
            ))}
          </svg>
        </li>
      ))}
    </ol>
  );
}
