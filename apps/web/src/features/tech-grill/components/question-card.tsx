'use client';
import type { TechQuestion } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { QuestionForm } from './question-form';

export interface QuestionCardProps {
  question: TechQuestion;
  busy: boolean;
  onAnswer: (value: string, detail: string) => void;
  onSkip: () => void;
  onContinue: () => void;
}

/** The current question: required ones have no Skip (BR-02); optional ones offer Skip and Continue with Recommendations (5.3). */
export function QuestionCard({
  question: q,
  busy,
  onAnswer,
  onSkip,
  onContinue,
}: QuestionCardProps) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const required = q.kind === 'mandatory';
  return (
    <div className="animate-fade-in rounded-2xl border border-accent/30 bg-white p-5 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge tone={required ? 'brand' : 'neutral'}>{required ? d.required : d.optional}</Badge>
        <span className="text-sm font-semibold text-ink">{q.title}</span>
      </div>
      <p dir="auto" className="text-[16px] leading-relaxed text-ink">
        {q.text}
      </p>
      <p className="mt-1 text-xs text-ink-faint">
        {d.why}: {q.whyAsking}
      </p>
      {q.prefill && (
        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          ✓ {d.known}: {q.prefill.reason}
        </p>
      )}
      {q.recommended?.reason && !q.prefill && (
        <p className="mt-3 rounded-xl bg-canvas px-3 py-2 text-sm text-ink-soft">
          ➡️ {d.recommended}: {q.recommended.reason}
        </p>
      )}
      <div className="mt-4">
        <QuestionForm
          key={q.id}
          question={q}
          submitLabel={d.send}
          busy={busy}
          onSubmit={onAnswer}
        />
      </div>
      {!required && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <Button variant="secondary" size="sm" disabled={busy} onClick={onSkip}>
            {d.skip}
          </Button>
          <Button variant="secondary" size="sm" disabled={busy} onClick={onContinue}>
            {d.continueRecs} →
          </Button>
          <span className="text-xs text-ink-faint">{d.optionalNote}</span>
        </div>
      )}
    </div>
  );
}
