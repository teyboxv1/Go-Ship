import type { BackendContractContent, Invariant } from '@go-ship/schemas';
import { snake } from '../names';
import { agentRules, compiledRuleIds, requiredRules, sideEffect, stubbable } from '../rules/agent';
import { locationOps } from '../rules/critical';
import { requirementLine } from '../rules/requirements';

/*
 * V1: one plain line per code rule for the business-rules phase, saying who does what: Go Ship
 * already enforces it, the coding agent builds it (and whether the action is refused until then),
 * or Go Ship could not place it. Computed from the same helpers as the pack: never assumed.
 */

type C = BackendContractContent;

const kebab = (s: string) => snake(s).replace(/_/g, '-');

/** The rule file of an operation on this stack. */
export function ruleFile(c: C, op: string): string {
  if (c.target === 'laravel')
    return `app/GoShip/Rules/${op.replace(/^./, (ch) => ch.toUpperCase())}Rule.php`;
  if (c.target === 'supabase') return `the ${snake(op)} function`;
  return `server/rules/${kebab(op)}.ts`;
}

/** Who does what for one code rule (service, job, transaction, external). */
export function handoff(c: C, v: Invariant): string {
  const head = `${v.id} (${v.source}${v.needsReview ? ', please review' : ''}): ${v.statement}`;
  if (compiledRuleIds(c).has(v.id))
    return `${head} → Go Ship enforces it in the generated backend; do not build it again.`;
  const ops = locationOps(c, v);
  if (!ops.length)
    return `${head} → Go Ship could not place it (${v.location || 'no location'} is not an action of this app). Nothing is generated for it: check the app keeps it, and keep its tests in \`tests/rules/\` named [${v.id}].`;
  return `${head} → ${ops.map((o) => one(c, v, o.id)).join(' ')}`;
}

/** Who does what for the confirmed spec's requirements, by operation (the rest is in REQUIREMENTS.md). */
export function requirementHandoff(c: C): string[] {
  return (c.requirements ?? [])
    .filter((r) => r.checks.length)
    .flatMap((r) => {
      const ops = r.operations.filter((id) => c.operations.some((o) => o.id === id));
      if (!ops.length)
        return r.operations.length
          ? []
          : [
              `${requirementLine(r)} → Go Ship could not tie it to an action. Build what the server must refuse where it belongs, with tests named [${r.id}].`,
            ];
      const stub = stubbable(c) ? r.required.filter((id) => ops.includes(id)) : [];
      const files = [...new Set(ops.map((id) => `\`${ruleFile(c, id)}\``))].join(', ');
      const until = stub.length
        ? ` ${stub.join(', ')} ${stub.length > 1 ? 'answer' : 'answers'} 501 needs_implementation until then.`
        : '';
      return [
        `${requirementLine(r)} → You build and test it in ${files} (leave out what the contract already enforces, and say so in the test), with tests named [${r.id}].${until}`,
      ];
    });
}

function one(c: C, v: Invariant, opId: string): string {
  const op = c.operations.find((o) => o.id === opId)!;
  const file = `\`${ruleFile(c, opId)}\``;
  if (sideEffect(v))
    return `You build it in ${file} (${opId}); it runs after the action and never blocks it.`;
  if (requiredRules(c, op).includes(v))
    return stubbable(c)
      ? `You build it in ${file}: ${opId} answers 501 needs_implementation until that file is marked done.`
      : `${opId} is held (not generated) until this rule can be enforced on this stack.`;
  if (agentRules(c, op).includes(v))
    return `You build it in ${file}; ${opId} runs without it until then (marked not critical).`;
  return `You build it in ${file}.`;
}
