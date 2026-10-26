'use client';
import type { Answer } from '@go-ship/schemas';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/field';
import { PencilIcon } from '@/components/ui/icons';
import { useI18n } from '@/lib/i18n/language-provider';

export interface AnswerPairProps {
  index: number;
  answer: Answer;
  needsReview: boolean;
  busy: boolean;
  onEdit: (answerId: string, value: string) => void;
}

/** A settled decision: question + answer, editable in place. */
export function AnswerPair({ index, answer: a, needsReview, busy, onEdit }: AnswerPairProps) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(a.value);
  return (
    <li
      className={`group rounded-xl px-3 py-2.5 ${needsReview ? 'bg-amber-500/10 ring-1 ring-amber-500/25' : 'hover:bg-surface'}`}
    >
      <p dir="auto" className="text-sm text-ink-faint">
        <span className="me-1 font-mono text-[12px] text-ink-faint">{index}.</span>
        {a.questionText}
      </p>
      {editing ? (
        <div className="mt-2 space-y-2">
          <textarea
            dir="auto"
            rows={2}
            autoFocus
            className={inputClass}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t.cancel}
            </Button>
            <Button
              size="sm"
              disabled={busy || !value.trim()}
              onClick={() => {
                onEdit(a.id, value);
                setEditing(false);
              }}
            >
              {t.save}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-0.5 flex items-start justify-between gap-2">
          <p dir="auto" className="text-[15px] text-ink">
            {a.skipped ? <span className="italic text-ink-faint">{t.skipped}</span> : a.value}
          </p>
          <button
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-ink-faint hover:bg-hover hover:text-ink-soft sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => setEditing(true)}
          >
            <PencilIcon /> {t.edit}
          </button>
        </div>
      )}
    </li>
  );
}
