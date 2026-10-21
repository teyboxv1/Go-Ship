'use client';
import type { UserProjectType } from '@go-ship/schemas';
import { useI18n } from '@/lib/i18n/language-provider';

/** Website / Web Application selector (FR-02). Shows the AI suggestion without overriding the user. */
export function TypeToggle({
  value,
  suggested,
  onChange,
}: {
  value: UserProjectType | null;
  suggested?: UserProjectType | null;
  onChange: (v: UserProjectType) => void;
}) {
  const { t } = useI18n();
  const opts: [UserProjectType, string][] = [
    ['website', t.website],
    ['web-application', t.webApp],
  ];
  return (
    <div
      role="radiogroup"
      aria-label={t.typeLabel}
      className="inline-flex h-8 shrink-0 items-center rounded-xl bg-hover p-0.5"
    >
      {opts.map(([v, label]) => {
        const on = value === v;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(v)}
            className={`relative h-7 whitespace-nowrap rounded-[10px] px-2.5 text-[13px] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${on ? 'bg-white text-ink shadow-sm' : 'text-ink-faint hover:text-ink-soft'}`}
          >
            {label}
            {!value && suggested === v && (
              <span className="ms-1 rounded bg-[#fbeee8] px-1 text-[10px] text-[#9a4a2f]">
                {t.suggested}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
