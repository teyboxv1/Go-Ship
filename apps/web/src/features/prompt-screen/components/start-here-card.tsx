'use client';
import { CopyButton } from '@/components/ui/copy-button';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

/** The one thing to do now: copy the next phase (or the full prompt) into the AI tool. */
export function StartHereCard({
  tool,
  phase,
  summary,
  content,
}: {
  tool: string;
  /** The next phase number, or null to copy the full prompt. */
  phase: number | null;
  summary: string;
  content: string;
}) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  return (
    <section className="rounded-2xl border border-accent/40 bg-white p-5 shadow-[0_0_15px_rgba(217,119,87,0.12)]">
      <p className="text-xs font-semibold uppercase tracking-wide text-accent">{d.startHere}</p>
      <h2 className="mt-1 text-xl font-semibold text-ink">
        {phase ? d.startPhase(phase, tool) : d.startFull(tool)}
      </h2>
      {summary && (
        <p dir="auto" className="mt-1 text-sm text-ink-soft">
          {summary}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <CopyButton
          text={content}
          label={d.copy}
          copiedLabel={d.copied}
          variant="primary"
          size="md"
        />
        <p className="max-w-md text-xs text-ink-faint">{d.startNote}</p>
      </div>
    </section>
  );
}
