import type { BackendContractContent, SpecRule } from '@go-ship/schemas';

/*
 * V1 (C5): every requirement of the confirmed spec reaches the backend coding agent — the
 * outcome and each edge case ("the owner cannot request their own tool"). Go Ship names the rules
 * it enforces; the agent builds and tests the rest on the server. Nothing here is compiled.
 */

export const REQUIREMENTS = 'goship/REQUIREMENTS.md';

type C = Pick<BackendContractContent, 'invariants'>;

const enforced = (c: C, id: string) => c.invariants.filter((v) => v.source === id).map((v) => v.id);

/** `goship/REQUIREMENTS.md`: each spec rule with its outcome, edge cases and Go Ship rule ids. */
export function requirementsDoc(c: C, rules: SpecRule[]): string {
  return [
    '# Requirements from your confirmed spec',
    '',
    'Your backend meets every line below. Where a line is about data or access (who may do it, which values are accepted, what may change), build it on the server, not only in the screen, and add a test for it. Go Ship rules named here are in `docs/backend-contract.md`; `goship/ASSURANCE.md` has their status.',
    ...rules.flatMap((r) => {
      const ids = enforced(c, r.id);
      return [
        '',
        `## ${r.id}. ${r.feature}`,
        `- Given ${r.given}, when ${r.when}: ${r.then}`,
        ...r.edgeCases.map((x) => `- ${x}`),
        `- Go Ship rules: ${ids.length ? ids.join(', ') : 'none. You build all of it'}.`,
      ];
    }),
    '',
  ].join('\n');
}

/** The phase line that points the agent at the requirements. */
export function requirementsSection(rules: SpecRule[]): string[] {
  if (!rules.length) return [];
  return [
    '',
    '## Requirements from the spec',
    `Read \`${REQUIREMENTS}\` before you finish the business rules. It lists every requirement and edge case of the confirmed spec. Build each one about data or access on the server, with a test.`,
  ];
}
