'use client';
import type { Expertise } from '@go-ship/schemas';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

const LEVELS: Expertise[] = ['non-technical', 'semi-technical', 'vibe-coder'];

/** Progress through the five required questions (5.1) and the manual detail-level switch (FR-04). */
export function ProgressHeader({
  answered,
  total,
  level,
  busy,
  onLevel,
}: {
  answered: number;
  total: number;
  level: Expertise;
  busy: boolean;
  onLevel: (l: Expertise) => void;
}) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-[12rem] flex-1">
        <p className="mb-1.5 text-xs text-ink-faint">
          {answered < total ? d.progress(answered, total) : `${total}/${total} ✓`}
        </p>
        <ol className="flex gap-1.5" aria-label={d.progress(answered, total)}>
          {Array.from({ length: total }, (_, i) => (
            <li
              key={i}
              aria-current={i === answered ? 'step' : undefined}
              className={`h-1.5 flex-1 rounded-full ${i < answered ? 'bg-accent' : i === answered ? 'bg-accent/40' : 'bg-hover'}`}
            />
          ))}
        </ol>
      </div>
      <label className="flex items-center gap-2 text-xs text-ink-faint">
        {d.detailLevel}
        <select
          value={level}
          disabled={busy}
          onChange={(e) => onLevel(e.target.value as Expertise)}
          className="rounded-lg border border-line bg-white px-2 py-1 text-xs text-ink"
        >
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {d.levels[l]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
