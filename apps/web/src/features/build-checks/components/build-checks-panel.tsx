'use client';
import { useI18n } from '@/lib/i18n/language-provider';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { buildCheckCopy } from '../copy';
import { useBuildChecks } from '../hooks/use-build-checks';
import { BuildCheckCard } from './build-check-card';
import { PromptCopy } from './prompt-copy';

/**
 * Build checks read the user's project folder, so they only run through Claude + the Go Ship MCP
 * server on the user's computer. The website explains how to connect it and shows past results.
 */
export function BuildChecksPanel({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const t = buildCheckCopy[lang];
  const d = stepsDictionary[lang];
  const { latest } = useBuildChecks(projectId);
  const help = (
    <div className="space-y-2 text-sm text-ink-soft">
      <p>{d.checkBody}</p>
      <p className="font-medium text-ink">{d.checkHow}</p>
      <ol className="list-decimal space-y-1 ps-5">
        {d.checkSteps.map((s) => (
          <li key={s} dir="auto">
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
  if (!latest)
    return (
      <details className="group rounded-xl border border-line bg-surface p-4">
        <summary className="cursor-pointer list-none text-sm font-semibold text-ink">
          <span className="me-1 inline-block transition-transform group-open:rotate-90">›</span>
          {d.checkTitle}
        </summary>
        <div className="mt-3">{help}</div>
      </details>
    );
  return (
    <section className="space-y-4 rounded-xl border border-line bg-surface p-5">
      <h2 className="font-semibold tracking-tight text-[17px] text-ink">{d.checkHistory}</h2>
      <BuildCheckCard check={latest} t={t} />
      <PromptCopy
        title={latest.passed ? t.nextPrompt! : t.fixPrompt!}
        content={latest.fixPrompt}
        copyLabel={t.copy!}
        copiedLabel={t.copied!}
      />
      <details className="text-sm">
        <summary className="cursor-pointer text-ink-faint">{d.checkHow}</summary>
        <div className="mt-2">{help}</div>
      </details>
    </section>
  );
}
