'use client';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { StepCard } from '../components/step-card';
import { useProgress } from '../hooks/use-progress';
import { stepDetail } from '../step-detail';
import { stepHref } from '../step-links';

const primary =
  'inline-flex h-10 items-center justify-center rounded-xl bg-accent px-4 text-sm font-medium text-on-accent  hover:bg-white';
const secondary =
  'inline-flex h-10 items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink-soft hover:bg-hover';

/** Project home: status of every step, the next step, and a direct way back to the prompt. */
export function ProjectHome({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const d = stepsDictionary[lang];
  const { progress } = useProgress(projectId);
  if (!progress)
    return (
      <div className="mx-auto max-w-3xl space-y-3 px-4 py-8 sm:px-6" aria-busy="true">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-hover" />
        <div className="h-28 animate-pulse rounded-xl bg-hover" />
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-hover" />
          ))}
        </div>
      </div>
    );
  const promptReady = progress.steps.find((s) => s.id === 'prompt')?.status === 'done';
  const allDone = progress.steps.every((s) => s.status === 'done');
  const nextStep = progress.steps.find((s) => s.id === progress.next)!;
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <h1 dir="auto" className="font-semibold tracking-tight text-2xl text-ink">
        {progress.projectName}
      </h1>
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-brand">
            {allDone ? d.status.done : d.status.current}
          </p>
          <p className="mt-0.5 text-lg font-semibold text-ink">
            {allDone ? d.allDone : d.steps[nextStep.id]}
          </p>
          {!allDone && <p className="text-sm text-ink-soft">{d.stepAbout[nextStep.id]}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {promptReady && (
            <Link href={stepHref(projectId, 'prompt')} className={primary}>
              {d.viewPrompt}
            </Link>
          )}
          {!allDone && !(promptReady && nextStep.id === 'build') && (
            <Link
              href={stepHref(projectId, nextStep.id)}
              className={promptReady ? secondary : primary}
            >
              {d.next}: {d.steps[nextStep.id]} →
            </Link>
          )}
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2">
        {progress.steps.map((s, i) => (
          <StepCard
            key={s.id}
            step={s}
            n={i + 1}
            href={stepHref(projectId, s.id)}
            detail={stepDetail(s.id, progress, d)}
          />
        ))}
      </div>
    </div>
  );
}
