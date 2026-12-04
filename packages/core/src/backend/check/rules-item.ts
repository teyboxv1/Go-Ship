import type { BackendCheckItem, BackendContractContent, BackendPhaseId } from '@go-ship/schemas';
import { unverifiedRules } from '../rules/critical';
import { item } from './item';

/*
 * C0 task 10: a critical rule the coding tool implements (transaction, service, job) cannot be
 * checked by Go Ship before C3. It is always `not_verified`, whatever its done flag or the test
 * output says, so no phase or app reads as verified on Go Ship's evidence.
 */

const ruleTitle = (v: { id: string; source: string; statement: string }) =>
  `${v.id} (${v.source}): ${v.statement}`;

export function unverifiedRuleItems(
  c: BackendContractContent,
  phases: BackendPhaseId[],
): BackendCheckItem[] {
  const phase: BackendPhaseId = phases.includes('operations') ? 'operations' : phases[0]!;
  return unverifiedRules(c).map((v) =>
    item({
      id: 'rule-unverified',
      title: `Critical rule not verified: ${ruleTitle(v)}`,
      phase,
      status: 'not_verified',
      evidence: 'manual',
      detail: `${v.id} is ${v.enforcement} logic${v.location ? ` in ${v.location}` : ''}. Go Ship cannot check it yet: a done flag or a passing test run is not proof that it holds.`,
      fix: `Test ${v.id} by hand: try to break the rule (as two users at once, and as the wrong user) and confirm it is refused.`,
    }),
  );
}

/** Unverified critical rules, for the final message. */
export const unverifiedRuleTitles = (c: BackendContractContent) => unverifiedRules(c).map(ruleTitle);
