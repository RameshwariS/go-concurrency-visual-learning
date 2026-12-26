/** A row of options where one is always chosen. Arrow keys work because these are real radio buttons. */
export function Choices({ name, legend, hideLegend, options, value, onChange }: {
  name: string; legend: string; hideLegend?: boolean; options: { value: string; label: string; aria?: string }[]; value: string; onChange: (v: string) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={hideLegend ? "sr-only" : "pb-1.5 text-meta text-mute"}>{legend}</legend>
      <div className="flex divide-x divide-rule rounded-ui border border-rule [&>:first-child>span]:rounded-l-[7px] [&>:last-child>span]:rounded-r-[7px]">
        {options.map((o) => (
          <label key={o.value} className="relative flex min-w-min flex-auto">
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} aria-label={o.aria} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
            <span className="flex min-h-[38px] min-w-10 flex-1 items-center justify-center px-2.5 text-center text-meta leading-tight font-semibold text-mute peer-checked:bg-ink peer-checked:text-bg peer-hover:not-peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink @max-[345px]:min-w-8 @max-[345px]:px-1.5">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
