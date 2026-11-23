import type { ContractDraftInput } from './types';

const LANG = { en: 'English', ar: 'Arabic' } as const;
const lines = (xs: string[], none: string) => xs.map((x) => `- ${x}`).join('\n') || `- ${none}`;

/** Template variables for prompts/backend-contract.md. */
export function contractDraftVars(i: ContractDraftInput): Record<string, string> {
  return {
    language: LANG[i.language],
    tool: i.tool,
    target: i.target,
    projectName: i.projectName,
    summary: i.summary,
    entities: lines(i.entities, '(none)'),
    roles: lines(i.roles, '(none)'),
    rules: lines(i.rules, '(none)'),
    actions: lines(i.actions, '(none)'),
    journeys: lines(i.journeys, '(none)'),
    capabilities: i.capabilities || 'basic saved data',
    guest: i.guestAllowed ? 'yes — allowed' : 'no — sign-in required',
    repair: i.repair
      ? [
          "Your previous draft failed Go Ship's checks:",
          lines(i.repair.failed, '(none)'),
          '',
          'Previous draft:',
          '```json',
          i.repair.previous,
          '```',
          '',
          'Return the whole draft again with these problems fixed. Change nothing else.',
        ].join('\n')
      : '(none — this is the first draft)',
  };
}
