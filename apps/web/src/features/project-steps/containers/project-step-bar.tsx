'use client';
import type { StepId } from '@go-ship/schemas';
import { usePathname, useSearchParams } from 'next/navigation';
import { StepBar } from '../components/step-bar';
import { useProgress } from '../hooks/use-progress';
import { homeHref, stepHref } from '../step-links';

/** Which step the current URL shows. */
function activeStep(path: string, view: string | null): StepId | null {
  if (path.endsWith('/tech-stack')) return 'tech';
  if (path.endsWith('/design')) return 'design';
  if (path.endsWith('/prompt')) return 'prompt';
  if (path.endsWith('/home')) return null;
  return view === 'idea' ? 'idea' : view === 'grill' ? 'grill' : null;
}

/** The step bar shown on every project screen. */
export function ProjectStepBar({ projectId }: { projectId: string }) {
  const { progress } = useProgress(projectId);
  const path = usePathname();
  const view = useSearchParams().get('view');
  const active =
    activeStep(path, view) ??
    (path.endsWith('/home')
      ? null
      : progress?.steps.find((s) => s.id === 'grill')?.status === 'locked'
        ? 'idea'
        : 'grill');
  return (
    <StepBar
      progress={progress}
      active={active}
      hrefFor={(s) => stepHref(projectId, s)}
      homeHref={homeHref(projectId)}
    />
  );
}
