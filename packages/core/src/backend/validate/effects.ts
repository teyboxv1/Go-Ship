import type { Operation, ValidationFinding } from '@go-ship/schemas';
import { secondaryMoves } from '../transport';
import { finding, okIfEmpty, type Contract, type Pass } from './finding';

/*
 * Operation effects (C1). The effect is what every stage acts on (access needs, routes, adapters,
 * database functions), so it must agree with the contract's structure. An operation whose effect
 * does not — or whose secondary writes Go Ship cannot generate yet — is held, never generated
 * with a guessed meaning. An effect guessed from a legacy name is always shown for review.
 */

/** Failed effect findings hold only their operation (validate/holds.ts). */
export const EFFECT_HOLD = 'effect-unsupported';

const hold = (op: Operation, why: string) =>
  finding(6, EFFECT_HOLD, 'failed', `${op.id} is held: ${why}`, op.id);

const movesOwnTable = (c: Contract, op: Operation) =>
  c.stateMachines.some(
    (m) => m.entity === op.target.entity && m.transitions.some((t) => t.operation === op.id),
  );

function check(c: Contract, op: Operation): ValidationFinding[] {
  const out: ValidationFinding[] = [];
  if (op.effectSource === 'legacy-inferred')
    out.push(
      finding(
        6,
        'effect-legacy-inferred',
        'judgment',
        `${op.id}: effect "${op.effect}" was inferred from its name by the old rule, not declared. Confirm it.`,
        op.id,
      ),
    );
  if (op.target.entity !== op.entities[0])
    out.push(hold(op, `its target ${op.target.entity} is not its main table ${op.entities[0]}.`));
  if ((op.kind === 'query') !== (op.effect === 'read'))
    out.push(hold(op, `a ${op.kind} cannot have the effect "${op.effect}".`));
  if (op.effect === 'transition' && !movesOwnTable(c, op))
    out.push(
      hold(op, `it is a status move, but no state machine of ${op.target.entity} names it.`),
    );
  if (op.effect !== 'transition' && op.kind === 'command' && movesOwnTable(c, op))
    out.push(
      hold(
        op,
        `the ${op.target.entity} state machine moves its status, but its effect is "${op.effect}".`,
      ),
    );
  if (op.nested.length && op.effect !== 'create')
    out.push(hold(op, `nested rows are written only by a create (its effect is "${op.effect}").`));
  for (const m of secondaryMoves(c, op)) {
    // Represented and validated (C1); generating the second write in the same transaction comes
    // with the grants that decide who may make it (C2). Until then the operation is held.
    const target = c.entities.find((e) => e.name === op.target.entity);
    const link = target?.fields.find((f) => f.type === 'ref' && f.ref === m.entity);
    const why = !op.entities.includes(m.entity)
      ? `it moves ${m.entity}.${m.field} but does not list ${m.entity}.`
      : !link || !op.input.includes(link.name)
        ? `it moves ${m.entity}.${m.field} but ${op.target.entity} has no link to it in its input.`
        : `it also moves ${m.entity}.${m.field} through ${op.target.entity}.${link.name}; Go Ship does not generate that second write yet.`;
    out.push(hold(op, why));
  }
  return out;
}

export const effects: Pass = (c) => ({
  findings: okIfEmpty(
    6,
    'effects',
    'Every operation has an effect that matches its structure.',
    c.operations.flatMap((op) => check(c, op)),
  ),
});
