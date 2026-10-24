'use client';
import { useI18n } from '@/lib/i18n/language-provider';
import { buildCheckCopy } from '../copy';
import { useBuildChecks } from '../hooks/use-build-checks';
import { BuildCheckCard } from './build-check-card';
import { PromptCopy } from './prompt-copy';

/** Build-check loop on the web: how to run it from Claude, the latest result and its fix prompt. */
export function BuildChecksPanel({
  projectId,
  totalPhases,
}: {
  projectId: string;
  totalPhases: number;
}) {
  const { lang } = useI18n();
  const t = buildCheckCopy[lang];
  const { latest, lastPassed } = useBuildChecks(projectId);
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-white/70 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl text-ink">{t.title}</h2>
          <p className="max-w-xl text-sm text-ink-soft">{t.intro}</p>
        </div>
        {totalPhases > 0 && (
          <span className="rounded-full bg-hover px-3 py-1 text-xs text-ink-soft">
            {t.progress}: {lastPassed}/{totalPhases}
          </span>
        )}
      </div>
      <div className="rounded-xl bg-canvas px-3 py-2.5 text-sm">
        <span className="text-ink-faint">{t.howTo} </span>
        <code dir="auto" className="text-ink">
          “{t.say}”
        </code>
      </div>
      {latest ? (
        <>
          <BuildCheckCard check={latest} t={t} />
          <PromptCopy
            title={latest.passed ? t.nextPrompt! : t.fixPrompt!}
            content={latest.fixPrompt}
            copyLabel={t.copy!}
            copiedLabel={t.copied!}
          />
        </>
      ) : (
        <p className="text-sm text-ink-faint">{t.none}</p>
      )}
    </section>
  );
}
