import type { TechCopyLang, TechDecision, TechState } from '@go-ship/schemas';
import { answerFor } from './questions';

const label = (copy: TechCopyLang, id: string, value: string) =>
  copy.mandatory[id]?.options.find((o) => o.value === value)?.label ?? value;

const pick = (ds: TechDecision[], area: TechDecision['area']) => ds.find((d) => d.area === area);

/** Module 03 output (spec §10): the structured Technical Blueprint for prompt generation. */
export function technicalBlueprint(s: TechState, copy: TechCopyLang) {
  const value = (id: string) => answerFor(s, id)?.value ?? '';
  const ds = s.decisions;
  return {
    projectMaturity: label(copy, 'maturity', value('maturity')),
    expectedScale: label(copy, 'scale', value('scale')),
    budget: label(copy, 'budget', value('budget')),
    aiCodingTool: pick(ds, 'tool') ?? null,
    technicalPreferences: {
      mode: label(copy, 'preferences', value('preferences')),
      detail: answerFor(s, 'preferences')?.detail ?? '',
    },
    frontendFramework: pick(ds, 'frontend') ?? null,
    uiLibrary: pick(ds, 'ui') ?? null,
    architecture: pick(ds, 'architecture') ?? null,
    dataAndIntegrations: ds.filter((d) =>
      ['data', 'backend', 'auth', 'integrations'].includes(d.area),
    ),
    scalability: pick(ds, 'scalability') ?? null,
    hosting: pick(ds, 'hosting') ?? null,
    confirmedDecisions: s.confirmed ? ds : [],
    unresolvedAssumptions: [...s.assumptions, ...s.unresolved],
    confirmed: s.confirmed,
    detailLevel: s.detailLevel,
  };
}
export type TechnicalBlueprint = ReturnType<typeof technicalBlueprint>;
