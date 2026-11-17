'use client';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/state';
import { BackendLinkCard } from '@/features/backend-step';
import { BuildChecksPanel } from '@/features/build-checks';
import { stepHref } from '@/features/project-steps';
import { FollowUpPanel } from '@/features/tech-grill';
import { Thinking } from '@/features/workspace/components/message';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { DownloadAllBar } from '../components/download-all-bar';
import { OtherFormats } from '../components/other-formats';
import { PhaseCard } from '../components/phase-card';
import { PromptNotes } from '../components/prompt-notes';
import { StartHereCard } from '../components/start-here-card';
import { usePromptScreen } from '../hooks/use-prompt-screen';

const Skeleton = () => (
  <div className="space-y-3" aria-busy="true">
    <div className="h-8 w-48 animate-pulse rounded-lg bg-hover" />
    <div className="h-36 animate-pulse rounded-xl bg-hover" />
    {[0, 1, 2].map((i) => (
      <div key={i} className="h-20 animate-pulse rounded-xl bg-hover" />
    ))}
  </div>
);

/** The Prompt and Build steps: start here, phases to copy and tick off, notes, other formats. */
export function PromptScreen({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  const s = usePromptScreen(projectId);
  const p = s.prompt;
  const tool = s.progress?.toolName ?? d.yourTool;
  const done = new Set(s.progress?.phases.done ?? []);
  const phases = p?.phases ?? [];
  const nextIndex = phases.findIndex((_, i) => !done.has(i + 1));
  const usePhases = p?.recommended !== 'full' && phases.length > 0;
  const next = nextIndex >= 0 ? phases[nextIndex] : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="font-semibold tracking-tight text-xl text-ink">{d.promptTitle}</h1>
        {p && <p className="text-sm text-ink-soft">{d.promptIntro(tool)}</p>}
      </div>
      {s.error && <ErrorState message={s.error} />}
      {s.busy === 'loading' && <Skeleton />}

      {s.busy !== 'loading' && !p && (
        <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
          {s.techConfirmed ? (
            <>
              <p className="text-sm text-ink-soft">{d.stepAbout.prompt}</p>
              <Button disabled={s.busy !== null} onClick={s.generate}>
                {d.generate}
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-soft">{d.notReady}</p>
              <Link href={stepHref(projectId, 'tech')} className="text-sm text-brand underline">
                {d.goTech} →
              </Link>
            </>
          )}
          {s.busy === 'prompt' && <Thinking label={d.generating} />}
        </section>
      )}

      {p && (
        <>
          {usePhases && next && (
            <StartHereCard
              tool={tool}
              phase={nextIndex + 1}
              summary={next.summary}
              content={next.markdown}
            />
          )}
          {!usePhases && <StartHereCard tool={tool} phase={null} summary="" content={p.markdown} />}
          <PromptNotes warnings={p.warnings} gaps={p.specGaps} />
          <DownloadAllBar
            phases={phases.length}
            busy={s.busy !== null}
            downloading={s.busy === 'download'}
            onDownload={() => s.download()}
          />
          <ol id="build" className="scroll-mt-28 space-y-2">
            {phases.map((ph, i) => (
              <PhaseCard
                key={ph.title}
                n={i + 1}
                total={phases.length}
                title={ph.title}
                summary={ph.summary}
                markdown={ph.markdown}
                done={done.has(i + 1)}
                isNext={i === nextIndex}
                busy={s.busy !== null}
                onDone={(v) => s.markPhase(i + 1, v)}
                onDownload={() => s.download(i + 1)}
              />
            ))}
          </ol>
          <OtherFormats
            full={p.markdown}
            files={s.files}
            loadingFiles={s.busy === 'files'}
            onLoadFiles={s.loadFiles}
          />
          <BuildChecksPanel projectId={projectId} />
          <BackendLinkCard projectId={projectId} />
          <FollowUpPanel
            followUps={s.followUps}
            busy={s.busy !== null}
            writing={s.busy === 'followup'}
            onWrite={s.writeFollowUp}
          />
          <div className="flex items-center gap-3 border-t border-line pt-4">
            <Button variant="ghost" size="sm" disabled={s.busy !== null} onClick={s.generate}>
              ↻ {d.regenerate}
            </Button>
            {s.busy === 'prompt' && <Thinking label={d.generating} />}
          </div>
        </>
      )}
    </div>
  );
}
