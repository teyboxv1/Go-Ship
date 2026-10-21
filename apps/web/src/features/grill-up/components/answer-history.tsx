'use client';
import type { Answer } from '@go-ship/schemas';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/field';

export interface AnswerHistoryProps {
  answers: Answer[];
  reviewQuestionIds: string[];
  busy: boolean;
  onEdit: (answerId: string, value: string) => void;
}

function AnswerRow({
  a,
  review,
  busy,
  onEdit,
}: {
  a: Answer;
  review: boolean;
  busy: boolean;
  onEdit: AnswerHistoryProps['onEdit'];
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(a.value);
  return (
    <li
      className={`space-y-1 rounded-lg p-3 ${review ? 'bg-amber-50 ring-1 ring-amber-200' : 'bg-white'}`}
    >
      <p dir="auto" className="text-xs text-muted">
        {a.questionText}
      </p>
      {editing ? (
        <div className="space-y-2">
          <textarea
            dir="auto"
            rows={2}
            className={inputClass}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              disabled={busy || !value.trim()}
              onClick={() => {
                onEdit(a.id, value);
                setEditing(false);
              }}
            >
              Save
            </Button>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-2">
          <p dir="auto" className="text-sm">
            {a.skipped ? <Badge>skipped</Badge> : a.value}
          </p>
          <button
            className="shrink-0 text-xs text-brand hover:underline"
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
        </div>
      )}
      {review && (
        <p className="text-xs text-amber-700">An earlier answer changed — check this still fits.</p>
      )}
    </li>
  );
}

export function AnswerHistory({ answers, reviewQuestionIds, busy, onEdit }: AnswerHistoryProps) {
  if (answers.length === 0) return null;
  return (
    <details
      className="rounded-xl border border-slate-200 bg-slate-50 p-3"
      open={reviewQuestionIds.length > 0}
    >
      <summary className="cursor-pointer select-none text-sm font-medium">
        Your answers ({answers.length})
      </summary>
      <ol className="mt-3 space-y-2">
        {[...answers].reverse().map((a) => (
          <AnswerRow
            key={a.id}
            a={a}
            review={reviewQuestionIds.includes(a.questionId)}
            busy={busy}
            onEdit={onEdit}
          />
        ))}
      </ol>
    </details>
  );
}
