'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** Single choice answers on tap; multi choice toggles chips then submits. */
export function OptionPicker({
  options,
  multi,
  disabled,
  onPick,
}: {
  options: string[];
  multi: boolean;
  disabled: boolean;
  onPick: (value: string) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (o: string) =>
    setPicked((p) => (p.includes(o) ? p.filter((x) => x !== o) : [...p, o]));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = picked.includes(o);
          return (
            <button
              key={o}
              type="button"
              disabled={disabled}
              aria-pressed={multi ? on : undefined}
              onClick={() => (multi ? toggle(o) : onPick(o))}
              className={`rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-50 ${on ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white hover:border-brand'}`}
            >
              {o}
            </button>
          );
        })}
      </div>
      {multi && (
        <Button
          variant="secondary"
          disabled={disabled || picked.length === 0}
          onClick={() => onPick(picked.join(', '))}
        >
          Use selected ({picked.length})
        </Button>
      )}
    </div>
  );
}
