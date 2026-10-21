'use client';
import type { Question } from '@go-ship/schemas';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { inputClass } from '@/components/ui/field';
import { COVERAGE_LABELS, KIND_LABELS } from '../sections';
import { OptionPicker } from './option-picker';

export interface QuestionCardProps {
  question: Question;
  busy: boolean;
  onAnswer: (value: string) => void;
  onSkip: () => void;
}

/** One question at a time. Local state only holds the draft being typed. */
export function QuestionCard({ question: q, busy, onAnswer, onSkip }: QuestionCardProps) {
  const [draft, setDraft] = useState('');
  const isChoice = q.options.length > 0 && q.answerType !== 'text';
  const tone = q.kind === 'challenge' ? 'danger' : q.kind === 'confirm' ? 'warn' : 'brand';
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Badge tone={tone}>{KIND_LABELS[q.kind]}</Badge>
        {q.section && <Badge>{COVERAGE_LABELS[q.section]}</Badge>}
        {q.prefilled && <Badge tone="success">Already known</Badge>}
      </div>
      <h2 dir="auto" className="text-lg font-semibold leading-snug">
        {q.text}
      </h2>
      <details className="text-sm text-muted">
        <summary className="cursor-pointer select-none">Why am I asked this?</summary>
        <p className="mt-1">{q.whyAsking}</p>
      </details>

      <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-3 text-sm">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
          Recommended
        </p>
        <p dir="auto">{q.recommended.value}</p>
        <p className="mt-1 text-xs text-muted">{q.recommended.reason}</p>
        <Button className="mt-2" disabled={busy} onClick={() => onAnswer(q.recommended.value)}>
          Use recommended
        </Button>
      </div>

      {isChoice ? (
        <OptionPicker
          options={q.options}
          multi={q.answerType === 'multi'}
          disabled={busy}
          onPick={onAnswer}
        />
      ) : null}
      <div className="space-y-2">
        <label htmlFor="answer" className="text-sm font-medium">
          {isChoice ? 'Or write your own' : 'Your answer'}
        </label>
        <textarea
          id="answer"
          dir="auto"
          rows={3}
          className={inputClass}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !draft.trim()} onClick={() => onAnswer(draft)}>
            {busy ? 'Saving…' : 'Answer'}
          </Button>
          {q.kind !== 'challenge' && (
            <Button variant="secondary" disabled={busy} onClick={onSkip}>
              Not sure — skip
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
