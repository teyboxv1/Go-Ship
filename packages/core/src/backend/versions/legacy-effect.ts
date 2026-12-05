import type { EffectSource, OperationEffect, OperationV1, StateMachine } from '@go-ship/schemas';

/*
 * The effect of a v1 operation (fix plan C1). Structural evidence first: a query reads, a move in
 * its own table's state machine is a transition, nested writes create. Otherwise the legacy name
 * rule the b5.5 compiler used (`access/needs.ts`, `api/routes.ts`) decides, marked
 * `legacy-inferred` so nobody mistakes it for a confirmed effect.
 */

/** The b5.5 name rule, kept only to read v1 contracts. New drafts declare their effect. */
const LEGACY_CREATE = /^(create|add|place|book|make|submit|register|start|request|reserve)/i;

type C = { stateMachines: StateMachine[] };
type Op = Pick<OperationV1, 'id' | 'kind' | 'entities' | 'nested'>;

export interface InferredEffect {
  effect: OperationEffect;
  source: EffectSource;
  /** What the b5.5 compiler did with this operation (create vs update), for commands. */
  legacy: OperationEffect;
}

/** What b5.5 derived its access needs from: insert unless it moves its own table's status. */
function legacyEffect(c: C, op: Op): OperationEffect {
  if (op.kind === 'query') return 'read';
  const moves = c.stateMachines.some((m) =>
    m.transitions.some((t) => t.operation === op.id && m.entity === op.entities[0]),
  );
  if (moves) return 'transition';
  return LEGACY_CREATE.test(op.id) ? 'create' : 'update';
}

export function inferEffect(c: C, op: Op): InferredEffect {
  const legacy = legacyEffect(c, op);
  if (op.kind === 'query') return { effect: 'read', source: 'structural', legacy };
  if (legacy === 'transition') return { effect: 'transition', source: 'structural', legacy };
  if (op.nested.length) return { effect: 'create', source: 'structural', legacy };
  return { effect: legacy, source: 'legacy-inferred', legacy };
}
