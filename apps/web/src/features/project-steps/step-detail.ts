import type { ProjectProgress, StepId } from '@go-ship/schemas';
import type { stepsDictionary } from '@/lib/i18n/steps-dictionary';

type D = (typeof stepsDictionary)['en'];

/** Short localized fact under a step on the project home ("12 answers", "1 of 4 phases done"). */
export function stepDetail(id: StepId, p: ProjectProgress, d: D): string {
  const status = p.steps.find((s) => s.id === id)?.status;
  const techDone = p.steps.find((s) => s.id === 'tech')?.status === 'done';
  switch (id) {
    case 'grill':
      return p.answers ? d.detail.answers(p.answers) : '';
    case 'tech':
      return status === 'done'
        ? `${d.detail.confirmed}${p.toolName ? ` · ${p.toolName}` : ''}`
        : '';
    case 'design':
      return p.designChosen ? d.detail.chosen : techDone ? d.detail.recommendedDesign : '';
    case 'prompt':
      return status === 'done' ? d.detail.phases(p.phases.total) : '';
    case 'build':
      return p.phases.total ? d.detail.phasesDone(p.phases.done.length, p.phases.total) : '';
    default:
      return '';
  }
}
