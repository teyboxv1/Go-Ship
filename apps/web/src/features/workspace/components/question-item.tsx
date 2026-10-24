'use client';
import { MULTI_SEPARATOR } from '@go-ship/schemas';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { inputClass } from '@/components/ui/field';
import type { RoundAnswer, RoundQuestion } from '@/lib/api-client/types';
import { useI18n } from '@/lib/i18n/language-provider';

export type Draft = Omit<RoundAnswer, 'questionId'> | null;

export interface QuestionItemProps {
  index: number;
  question: RoundQuestion;
  draft: Draft;
  disabled: boolean;
  onDraft: (d: Draft) => void;
}

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 ${on ? 'border-accent bg-[#fbeee8] text-[#9a4a2f]' : 'border-line bg-white text-ink-soft hover:bg-hover'}`;

/** One numbered question of a round (grill-me format): question, why, recommendation; "Yes" accepts it. */
export function QuestionItem({ index, question: q, draft, disabled, onDraft }: QuestionItemProps) {
  const { t } = useI18n();
  const [writing, setWriting] = useState(false);
  const multi = q.answerType === 'multi';
  const picked = draft?.value?.split(MULTI_SEPARATOR).filter(Boolean) ?? [];
  const choose = (o: string) => {
    if (!multi) return onDraft({ value: o });
    const next = picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o];
    onDraft(next.length ? { value: next.join(MULTI_SEPARATOR) } : null);
  };
  const accepted = !!draft?.accept;
  return (
    <li
      className={`rounded-2xl border bg-white p-4 transition-colors sm:p-5 ${draft ? 'border-accent/40' : 'border-line'}`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-serif text-[15px] text-accent">Q{index}</span>
        {q.title && <span className="text-sm font-semibold text-ink">{q.title}</span>}
        {q.kind === 'challenge' && <Badge tone="danger">!</Badge>}
        {draft && <span className="ms-auto text-xs text-emerald-700">✓</span>}
      </div>
      <p dir="auto" className="text-[15px] leading-relaxed text-ink">
        {q.text}
      </p>
      {q.whyAsking && (
        <p className="mt-1 text-xs text-ink-faint">
          {t.why}: {q.whyAsking}
        </p>
      )}

      <div className="mt-3 rounded-xl bg-canvas px-3 py-2.5 text-sm">
        <span className="me-1 text-accent">➡️ {t.recommended}:</span>
        <span dir="auto" className="whitespace-pre-line text-ink">
          {q.recommended.value}
        </span>
        {q.recommended.reason && (
          <span className="block text-xs text-ink-faint">{q.recommended.reason}</span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          className={chip(accepted)}
          aria-pressed={accepted}
          onClick={() => onDraft(accepted ? null : { accept: true })}
        >
          ✓ {t.yes}
        </button>
        {q.answerType !== 'text' &&
          q.answerType !== 'yes_no' &&
          q.options.map((o) => (
            <button
              key={o}
              type="button"
              disabled={disabled}
              className={chip(!accepted && picked.includes(o))}
              aria-pressed={picked.includes(o)}
              onClick={() => choose(o)}
            >
              {o}
            </button>
          ))}
        <button
          type="button"
          disabled={disabled}
          className={chip(writing)}
          onClick={() => setWriting((w) => !w)}
        >
          ✎ {q.answerType === 'text' ? t.ownAnswer : t.other}
        </button>
        {q.kind !== 'challenge' && q.kind !== 'structure' && (
          <button
            type="button"
            disabled={disabled}
            className={chip(!!draft?.skip)}
            aria-pressed={!!draft?.skip}
            onClick={() => onDraft(draft?.skip ? null : { skip: true })}
          >
            {q.topic || q.kind === 'confirm-set' ? t.notSure : t.skip}
          </button>
        )}
      </div>
      {writing && (
        <textarea
          dir="auto"
          rows={2}
          autoFocus
          disabled={disabled}
          className={`${inputClass} mt-3`}
          value={!draft?.accept && !draft?.skip ? (draft?.value ?? '') : ''}
          onChange={(e) => onDraft(e.target.value.trim() ? { value: e.target.value } : null)}
        />
      )}
    </li>
  );
}
