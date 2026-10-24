'use client';
import type { TechQuestion } from '@go-ship/schemas';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/field';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

const chip = (on: boolean) =>
  `rounded-xl border px-3 py-2 text-start text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50 ${on ? 'border-accent bg-[#fbeee8] text-[#9a4a2f]' : 'border-line bg-white text-ink-soft hover:bg-hover'}`;

/** Free text is needed for "Other" and for preferred technologies / an existing codebase. */
const needsDetail = (v: string) => ['other', 'preferred', 'existing'].includes(v);

export interface QuestionFormProps {
  question: TechQuestion;
  initialValue?: string;
  initialDetail?: string;
  submitLabel: string;
  busy: boolean;
  onSubmit: (value: string, detail: string) => void;
  onCancel?: () => void;
}

/** Options (single / multi), "Other" free text and an optional detail field. */
export function QuestionForm({
  question: q,
  initialValue,
  initialDetail = '',
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: QuestionFormProps) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const start = initialValue ?? q.prefill?.value ?? '';
  const [picked, setPicked] = useState<string[]>(start ? start.split('\n') : []);
  const [detail, setDetail] = useState(initialDetail);
  const [otherText, setOtherText] = useState('');
  const multi = q.answerType === 'multi';
  const toggle = (v: string) =>
    setPicked((p) => (multi ? (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]) : [v]));
  const showDetail = q.answerType === 'text' || picked.some(needsDetail);
  const hasOtherOption = q.options.some((o) => o.value === 'other');
  const value = q.answerType === 'text' ? detail : picked.length ? picked.join('\n') : otherText;
  const ready = q.answerType === 'text' ? !!detail.trim() : picked.length > 0 || !!otherText.trim();
  const rec = q.recommended?.value.split('\n') ?? [];
  return (
    <div className="space-y-3">
      {q.answerType !== 'text' && (
        <div className="grid gap-2 sm:grid-cols-2">
          {q.options.map((o) => (
            <button
              key={o.value}
              type="button"
              disabled={busy}
              aria-pressed={picked.includes(o.value)}
              className={chip(picked.includes(o.value))}
              onClick={() => toggle(o.value)}
            >
              {o.label}
              {rec.includes(o.value) && (
                <span className="ms-1.5 rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700">
                  {d.recommended}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {q.allowOther && !hasOtherOption && q.answerType !== 'text' && (
        <input
          dir="auto"
          className={inputClass}
          placeholder={`${d.other}: ${d.otherPlaceholder}`}
          value={otherText}
          disabled={busy}
          onChange={(e) => {
            setOtherText(e.target.value);
            if (e.target.value) setPicked([]);
          }}
        />
      )}
      {showDetail && (
        <textarea
          dir="auto"
          rows={2}
          className={inputClass}
          placeholder={q.answerType === 'text' ? d.otherPlaceholder : d.detailPlaceholder}
          value={detail}
          disabled={busy}
          onChange={(e) => setDetail(e.target.value)}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={busy || !ready}
          onClick={() =>
            onSubmit(
              q.answerType === 'text' ? detail : value,
              q.answerType === 'text' ? '' : detail,
            )
          }
        >
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {d.cancel}
          </Button>
        )}
      </div>
    </div>
  );
}
