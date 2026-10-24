import type { Blueprint } from '@go-ship/schemas';
import { requirementText } from './clean-text';

const tag = (status: string) => (status === 'confirmed' ? '' : ' _(proposed)_');

/** "## Modules & Sections": each section with its features (navigation skeleton for the builder). */
export function modulesText(bp: Blueprint): string {
  const features = new Map(
    bp.coreFeatures
      .filter((f) => f.status !== 'rejected')
      .map((f) => [f.id, requirementText(f.text)]),
  );
  const mods = bp.modules.filter((m) => m.status !== 'rejected');
  if (!mods.length) return '';
  const body = mods
    .map((m) => {
      const fs = m.featureIds.map((id) => features.get(id)).filter(Boolean);
      return `- **${m.name}**${tag(m.status)}${fs.length ? `: ${fs.join('; ')}` : ''}`;
    })
    .join('\n');
  return `## Modules & Sections\nUse these as the main navigation areas:\n${body}\n`;
}

/** "## User Journeys": ordered steps per role; build screens so each journey works end to end. */
export function journeysText(bp: Blueprint): string {
  const js = bp.journeys.filter((j) => j.status !== 'rejected' && j.steps.length);
  if (!js.length) return '';
  const body = js
    .map(
      (j) =>
        `- **${j.role}**${tag(j.status)}: ${j.steps
          .filter((s) => s.status !== 'rejected')
          .map((s) => s.label)
          .join(' → ')}`,
    )
    .join('\n');
  return `## User Journeys\nEach journey must work end to end with mock data:\n${body}\n`;
}
