'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** Single choice answers on tap; multi choice toggles then confirms. */
export function OptionChips({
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
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors duration-150 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${on ? 'border-accent bg-[#fbeee8] text-[#9a4a2f]' : 'border-line bg-white text-ink-soft hover:bg-hover'}`}
            >
              {multi && on ? '✓ ' : ''}
              {o}
            </button>
          );
        })}
      </div>
      {multi && (
        <Button
          size="sm"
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
