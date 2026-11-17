import type { BuildSpecInput } from './types';

const LANG = { en: 'English', ar: 'Arabic' } as const;
const lines = (xs: string[], none: string) => xs.map((x) => `- ${x}`).join('\n') || `- ${none}`;

/** Template variables for prompts/build-spec.md. */
export function buildSpecVars(i: BuildSpecInput): Record<string, string> {
  return {
    language: LANG[i.language],
    tool: i.tool,
    projectName: i.projectName,
    summary: i.summary,
    users: i.users.join('; ') || 'not stated',
    languages: i.bilingual ? 'Arabic and English (bilingual, RTL for Arabic)' : LANG[i.language],
    bilingualNote: i.bilingual ? ', each with its Arabic and English text' : '',
    features: lines(i.features, '(none)'),
    pages: lines(i.pages, '(none — derive from the journeys)'),
    journeys: lines(i.journeys, '(none)'),
    flows: lines(i.flows ?? [], '(none)'),
    decisions: lines(i.decisions, '(none)'),
    constraints: lines(i.constraints, '(none)'),
    later: i.later.join('; ') || 'nothing',
    structure: i.structure || '(none — the tool has its own built-in structure)',
  };
}
