'use client';
import { MULTI_SEPARATOR } from '@go-ship/schemas';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/field';
import type { RoundAnswer, RoundQuestion } from '@/lib/api-client/types';
import { grillDictionary } from '@/lib/i18n/grill-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

export type Draft = Omit<RoundAnswer, 'questionId'>;

export interface QuestionItemProps {
  /** "Question 3 of about 10". */
  label: string;
  question: RoundQuestion;
  disabled: boolean;
  /** Sends the answer right away (one tap). */
  onAnswer: (d: Draft) => void;
}

const chip = (on: boolean, strong = false) =>
  `rounded-full border px-3.5 py-2 text-start text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 ${
    on || strong
      ? 'border-accent bg-[#fbeee8] text-[#9a4a2f]'
      : 'border-line bg-white text-ink-soft hover:bg-hover'
  }`;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * One question, answered in one tap: the recommended answer first (with its reason), the other
 * options, "Other" to type, and "Not sure". Multi-choice questions toggle, then send.
 */
export function QuestionItem({ label, question: q, disabled, onAnswer }: QuestionItemProps) {
  const { t, lang } = useI18n();
  const g = grillDictionary[lang];
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const multi = q.answerType === 'multi';
  const showOptions = q.answerType !== 'text' && q.answerType !== 'yes_no';
  // The recommendation is shown once, as the first answer — not repeated among the options.
  const options = showOptions ? q.options.filter((o) => !same(o, q.recommended.value)) : [];
  const toggle = (o: string) =>
    setPicked((p) => (p.includes(o) ? p.filter((x) => x !== o) : [...p, o]));
  return (
    <li className="rounded-2xl border border-line bg-white p-4 sm:p-5">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-accent">{label}</span>
        {q.title && <span className="text-sm font-semibold text-ink">· {q.title}</span>}
        {q.kind === 'challenge' && <Badge tone="danger">!</Badge>}
      </div>
      <p dir="auto" className="text-[15px] leading-relaxed text-ink">
        {q.text}
      </p>
      {q.whyAsking && (
        <p className="mt-1 text-xs text-ink-faint">
          {t.why}: {q.whyAsking}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-2">
        <button
          type="button"
          disabled={disabled}
          className={`${chip(false, true)} rounded-2xl`}
          onClick={() => onAnswer({ accept: true })}
        >
          <span className="me-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">
            {t.recommended}
          </span>
          <span dir="auto" className="whitespace-pre-line">
            {q.recommended.value}
          </span>
          {q.recommended.reason && (
            <span dir="auto" className="mt-0.5 block text-xs text-ink-faint">
              {q.recommended.reason}
            </span>
          )}
        </button>
        {options.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {options.map((o) => (
              <button
                key={o}
                type="button"
                disabled={disabled}
                className={chip(picked.includes(o))}
                aria-pressed={multi ? picked.includes(o) : undefined}
                onClick={() => (multi ? toggle(o) : onAnswer({ value: o }))}
              >
                {multi && picked.includes(o) ? '✓ ' : ''}
                <span dir="auto">{o}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            className={chip(writing)}
            aria-expanded={writing}
            onClick={() => setWriting((w) => !w)}
          >
            ✎ {q.answerType === 'text' ? t.ownAnswer : t.other}
          </button>
          {q.kind !== 'challenge' && q.kind !== 'structure' && (
            <button
              type="button"
              disabled={disabled}
              className={chip(false)}
              onClick={() => onAnswer({ skip: true })}
            >
              {q.topic || q.kind === 'confirm-set' ? t.notSure : t.skip}
            </button>
          )}
        </div>
        {multi && picked.length > 0 && (
          <Button
            className="self-start"
            disabled={disabled}
            onClick={() => onAnswer({ value: picked.join(MULTI_SEPARATOR) })}
          >
            {g.sendSelected(picked.length)}
          </Button>
        )}
        {writing && (
          <div className="space-y-2">
            <textarea
              dir="auto"
              rows={2}
              autoFocus
              disabled={disabled}
              className={inputClass}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && text.trim()) {
                  e.preventDefault();
                  onAnswer({ value: text });
                }
              }}
            />
            <Button disabled={disabled || !text.trim()} onClick={() => onAnswer({ value: text })}>
              {t.sendAnswer}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
