'use client';
import { useState } from 'react';
import type { TechView } from '@/lib/api-client/tech';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { QuestionForm } from './question-form';

/** Previous answers; each can be changed in place (FR-05, 5.2). */
export function AnswerHistory({
  history,
  busy,
  onChange,
}: {
  history: TechView['history'];
  busy: boolean;
  onChange: (questionId: string, value: string, detail: string) => void;
}) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const [editing, setEditing] = useState<string | null>(null);
  if (!history.length) return null;
  const labelOf = (h: TechView['history'][number]) => {
    if (h.answer.skipped) return d.skipped;
    const labels = h.answer.value
      .split('\n')
      .map((v) => h.question?.options.find((o) => o.value === v)?.label ?? v);
    return [labels.join(', '), h.answer.detail].filter(Boolean).join(' — ');
  };
  return (
    <section>
      <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
        {d.answers}
      </h2>
      <ol className="space-y-1">
        {history.map((h) => (
          <li key={h.answer.questionId} className="group rounded-xl px-3 py-2 hover:bg-surface">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-ink-faint">{h.question?.title ?? h.answer.topic}</p>
                <p
                  dir="auto"
                  className={`text-sm ${h.answer.skipped ? 'italic text-ink-faint' : 'text-ink'}`}
                >
                  {labelOf(h)}
                </p>
              </div>
              {h.question && editing !== h.answer.questionId && (
                <button
                  className="shrink-0 rounded-md px-1.5 py-0.5 text-xs text-ink-faint hover:bg-hover hover:text-ink-soft sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
                  disabled={busy}
                  onClick={() => setEditing(h.answer.questionId)}
                >
                  {d.change}
                </button>
              )}
            </div>
            {editing === h.answer.questionId && h.question && (
              <div className="mt-2">
                <QuestionForm
                  question={{ ...h.question, prefill: null }}
                  initialValue={h.answer.skipped ? '' : h.answer.value}
                  initialDetail={h.answer.detail}
                  submitLabel={d.save}
                  busy={busy}
                  onCancel={() => setEditing(null)}
                  onSubmit={(value, detail) => {
                    onChange(h.answer.questionId, value, detail);
                    setEditing(null);
                  }}
                />
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
