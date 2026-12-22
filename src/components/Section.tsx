/** Heading on the left, text on the right, on the same columns as the player. */
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-4 py-[clamp(30px,3.4vw,50px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <h2 className="max-w-[17ch] font-display text-[clamp(26px,2.7vw,36px)] leading-[1.08] font-semibold tracking-[-0.01em] text-balance">{title}</h2>
      <div className="space-y-4 text-[18px] leading-[1.6] max-w-[64ch] text-pretty">{children}</div>
    </section>
  );
}
