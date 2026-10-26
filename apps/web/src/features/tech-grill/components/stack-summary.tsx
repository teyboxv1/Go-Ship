'use client';
import type { TechArea, TechState } from '@go-ship/schemas';
import { Button } from '@/components/ui/button';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { DecisionRow } from './decision-row';

export interface StackSummaryProps {
  tech: TechState;
  busy: boolean;
  onCustomize: (area: TechArea, choice: string) => void;
  onAccept: () => void;
  onBack: () => void;
}

/** Recommended Tech Stack (5.4): built now vs. planned for later, assumptions, Accept / Customize / Back. */
export function StackSummary({ tech, busy, onCustomize, onAccept, onBack }: StackSummaryProps) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  // Hosting and scaling are notes, not features to build later — shown as one line instead of cards.
  const NOTES = ['hosting', 'scalability'];
  const group = (scope: 'now' | 'future') =>
    tech.decisions.filter(
      (x) => x.scope === scope && !(scope === 'future' && NOTES.includes(x.area)),
    );
  const notes = tech.decisions.filter((x) => x.scope === 'future' && NOTES.includes(x.area));
  const open = [...tech.assumptions, ...tech.unresolved];
  const editable = !tech.confirmed;
  const section = (title: string, note: string, scope: 'now' | 'future') => (
    <section>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <p className="mb-2 text-xs text-ink-faint">{note}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {group(scope).map((x) => (
          <DecisionRow
            key={x.area}
            decision={x}
            busy={busy}
            editable={editable}
            onCustomize={(c) => onCustomize(x.area, c)}
          />
        ))}
      </ul>
    </section>
  );
  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-semibold tracking-tight text-xl text-ink">{d.summary}</h2>
        <p className="text-sm text-ink-soft">{d.summaryIntro}</p>
      </div>
      {section(d.now, d.nowNote, 'now')}
      {group('future').length > 0 && section(d.later, d.laterNote, 'future')}
      {notes.length > 0 && (
        <p className="text-xs text-ink-faint">{notes.map((x) => x.choice).join(' · ')}</p>
      )}
      {open.length > 0 && (
        <section className="rounded-xl bg-amber-500/10 p-3">
          <h3 className="text-sm font-semibold text-amber-300">{d.assumptions}</h3>
          <ul className="mt-1 list-disc space-y-0.5 ps-5 text-sm text-amber-300">
            {open.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}
      {!tech.confirmed && (
        <div className="sticky bottom-0 -mx-1 flex flex-wrap gap-2 bg-gradient-to-t from-canvas via-canvas to-transparent px-1 pb-1 pt-4">
          <Button disabled={busy} onClick={onAccept}>
            ✓ {d.accept}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onBack}>
            ← {d.back}
          </Button>
        </div>
      )}
    </div>
  );
}
