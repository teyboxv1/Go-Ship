import type { BackendCheckItem, BackendContractContent, BackendPhaseId } from '@go-ship/schemas';
import type { Invariant } from '@go-ship/schemas';
import { unverifiedRules } from '../rules/critical';
import { visibilityState } from '../rules/visibility';
import { item } from './item';

/*
 * C0 task 10: a critical rule the coding tool implements (transaction, service, job) cannot be
 * checked by Go Ship before C3. It is always `not_verified`, whatever its done flag or the test
 * output says, so no phase or app reads as verified on Go Ship's evidence. The same holds for an
 * `rls` rule whose link to the generated policies C0 cannot prove (rules/visibility.ts): a policy
 * on the table is not proof that it carries the rule.
 */

/** Critical rules Go Ship cannot show to hold: server rules, and unproven `rls` rules. */
export const uncheckedRules = (c: BackendContractContent): Invariant[] => [
  ...unverifiedRules(c),
  ...c.invariants.filter((v) => v.enforcement === 'rls' && visibilityState(c, v) !== 'established'),
];

const detailOf = (v: Invariant) =>
  v.enforcement === 'rls'
    ? `${v.id} limits who sees ${v.location || 'its rows'}. Go Ship generated row-level policies for that table, but cannot show that they carry this rule: no fixed filter is tied to a column the rule names.`
    : `${v.id} is ${v.enforcement} logic${v.location ? ` in ${v.location}` : ''}. Go Ship cannot check it yet: a done flag or a passing test run is not proof that it holds.`;

const ruleTitle = (v: { id: string; source: string; statement: string }) =>
  `${v.id} (${v.source}): ${v.statement}`;

export function unverifiedRuleItems(
  c: BackendContractContent,
  phases: BackendPhaseId[],
): BackendCheckItem[] {
  const phase: BackendPhaseId = phases.includes('operations') ? 'operations' : phases[0]!;
  return uncheckedRules(c).map((v) =>
    item({
      id: 'rule-unverified',
      title: `Critical rule not verified: ${ruleTitle(v)}`,
      phase,
      status: 'not_verified',
      evidence: 'manual',
      detail: detailOf(v),
      fix: `Test ${v.id} by hand: try to break the rule (as two users at once, and as the wrong user) and confirm it is refused.`,
    }),
  );
}

/** Unverified critical rules, for the final message. */
export const unverifiedRuleTitles = (c: BackendContractContent) => uncheckedRules(c).map(ruleTitle);
