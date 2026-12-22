/** A row of options where one is always chosen. Arrow keys work because these are real radio buttons. */
export function Choices({ name, legend, hideLegend, options, value, onChange, note }: {
  name: string; legend: string; hideLegend?: boolean; options: { value: string; label: string; aria?: string }[]; value: string; onChange: (v: string) => void; note?: string;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={hideLegend ? "sr-only" : "pb-1.5 text-mute"}>{legend}</legend>
      <div className="flex rounded-[10px] bg-stage p-[3px]">
        {options.map((o) => (
          <label key={o.value} className="relative grid flex-1">
            <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} aria-label={o.aria} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
            <span className="grid min-h-[38px] place-items-center rounded-[7px] px-2.5 font-semibold whitespace-nowrap peer-checked:bg-raise peer-checked:shadow-[0_0_0_1px_var(--color-line)] peer-focus-visible:outline-3 peer-focus-visible:outline-chan @max-[345px]:px-1.5">{o.label}</span>
          </label>
        ))}
      </div>
      {note && <p className="pt-1.5 text-mute">{note}</p>}
    </fieldset>
  );
}
