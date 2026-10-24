import type { ProposeStructureInput } from './types';

const live = <T extends { status: string }>(xs: T[]) => xs.filter((x) => x.status !== 'rejected');
const lines = (xs: string[]) => xs.join('\n') || 'none';

/** Template variables for propose-structure.md (everything the architect needs, nothing rejected). */
export function structureVars(i: ProposeStructureInput) {
  const bp = i.blueprint;
  const confirmed = [
    ...bp.modules.filter((m) => m.status === 'confirmed').map((m) => `Section: ${m.name}`),
    ...bp.journeys
      .filter((j) => j.status === 'confirmed')
      .map((j) => `Journey (${j.role}): ${j.steps.map((s) => s.label).join(' -> ')}`),
  ];
  return {
    summary: bp.summary || '(none)',
    users: lines(live(bp.targetUsers).map((u) => `- ${u.text}`)),
    features: lines(live(bp.coreFeatures).map((f) => `- ${f.id} — ${f.text}`)),
    pages: lines(live(bp.pages).map((p) => `- ${p.text}`)),
    confirmed: lines(confirmed),
    notes: i.notes.trim() || 'none',
  };
}
