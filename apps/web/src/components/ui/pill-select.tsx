import { ChevronIcon } from './icons';

export interface PillSelectProps<T extends string> {
  id: string;
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}

/** Pill-looking button backed by a native <select>: keyboard, screen reader and mobile pickers for free. */
export function PillSelect<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: PillSelectProps<T>) {
  const current = options.find(([v]) => v === value)?.[1] ?? value;
  return (
    <div className="relative inline-flex h-8 shrink-0 items-center gap-1 rounded-xl pl-2.5 pr-2 text-[13px] text-ink-faint transition-colors duration-200 focus-within:ring-2 focus-within:ring-accent/40 hover:bg-hover hover:text-ink-soft">
      <span className="whitespace-nowrap">{current}</span>
      <ChevronIcon className="h-3.5 w-3.5 opacity-75" />
      <select
        id={id}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}
