'use client';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** Length warnings and spec gaps as short, calm notes. */
export function PromptNotes({ warnings, gaps }: { warnings: string[]; gaps: string[] }) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  if (!warnings.length && !gaps.length) return null;
  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-900">
      <p className="font-semibold">{d.notesTitle}</p>
      <ul className="mt-1 list-disc space-y-0.5 ps-5">
        {warnings.map((w) => (
          <li key={w} dir="auto">
            {w}
          </li>
        ))}
        {gaps.length > 0 && (
          <li dir="auto">
            {d.gapNote} {gaps.join('; ')}
          </li>
        )}
      </ul>
    </section>
  );
}
