import { scenarios } from "@/scenarios";
import { hue, SHAPES } from "@/player/shapes";
import { endings } from "@/sim";

/** Every order in which the three goroutines of the first lesson can print, worked out by the engine. */
const orders = endings(scenarios.order.build({})).endings.map((e) => e.output.map(Number)).sort((a, b) => a.join().localeCompare(b.join()));

export function Orders() {
  return (
    <ol className="grid grid-cols-6 gap-x-[clamp(8px,2vw,28px)]">
      {orders.map((order) => (
        <li key={order.join()} className="border-t-2 border-line pt-4">
          <span className="sr-only">{order.map((i) => `goroutine ${i + 1}`).join(", then ")}</span>
          {order.map((i) => (
            <svg key={i} viewBox="-7.5 -7.5 15 15" className="mx-auto mb-4 block w-[clamp(20px,3.4vw,42px)]" style={hue(i + 1)} aria-hidden="true"><path d={SHAPES[i + 1]} fill="var(--c)" /></svg>
          ))}
        </li>
      ))}
    </ol>
  );
}
