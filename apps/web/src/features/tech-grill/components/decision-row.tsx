'use client';
import type { TechDecision } from '@go-ship/schemas';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { inputClass } from '@/components/ui/field';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** One recommendation: area, choice, reason, warning; customizable in place (FR-09). */
export function DecisionRow({
  decision: x,
  busy,
  editable,
  onCustomize,
}: {
  decision: TechDecision;
  busy: boolean;
  editable: boolean;
  onCustomize: (choice: string) => void;
}) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState(x.choice);
  const save = () => {
    setEditing(false);
    if (choice.trim() && choice.trim() !== x.choice) onCustomize(choice.trim());
  };
  return (
    <li className="rounded-xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-ink-faint">
          {d.areas[x.area]}
        </span>
        {x.source === 'user' && <Badge tone="brand">{d.yourChoice}</Badge>}
        {editable && x.area !== 'tool' && !editing && (
          <button
            className="ms-auto rounded-md px-1.5 py-0.5 text-xs text-brand hover:bg-hover"
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            {d.customize}
          </button>
        )}
      </div>
      {editing ? (
        <input
          dir="auto"
          autoFocus
          aria-label={d.areas[x.area]}
          className={`${inputClass} mt-1.5`}
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <p dir="auto" className="mt-0.5 font-semibold text-ink">
          {x.choice}
        </p>
      )}
      <p dir="auto" className="mt-1 text-sm leading-relaxed text-ink-soft">
        {x.reason}
      </p>
      {x.warning && (
        <p className="mt-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-sm text-amber-300">
          ⚠ {x.warning}
        </p>
      )}
    </li>
  );
}
