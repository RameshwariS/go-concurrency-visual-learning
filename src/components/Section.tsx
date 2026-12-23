import { Gopher } from "./Gopher";
import { anchor, headingOf, kindOf } from "@/content/anchor";

/** A part of a lesson. What goes wrong and what to remember stand out from the explanations. */
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { label, rest } = headingOf(title);
  const kind = kindOf(title);
  return (
    <section id={anchor(title)} data-kind={kind} className="sec">
      <h2 className="h2">{label && <><span className="text-fault">{label}</span> </>}{rest}</h2>
      {kind === "mistake" && <Gopher mood="unsure" peek className="" />}
      <div className="read">{children}</div>
    </section>
  );
}
