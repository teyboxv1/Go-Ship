import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { snake } from '../names';

const CREATE = /^(create|add|place|book|make|submit|register|start|request|reserve)/i;

export type OpKind = 'list' | 'create' | 'transition' | 'update';

/** What an operation does: list rows, create one, move a status, or update fields. */
export function opKind(c: Pick<BackendContractContent, 'stateMachines'>, op: Operation): OpKind {
  if (op.kind === 'query') return 'list';
  if (c.stateMachines.some((m) => m.transitions.some((t) => t.operation === op.id)))
    return 'transition';
  return CREATE.test(op.id) ? 'create' : 'update';
}

/**
 * The HTTP route of an operation on an own server (TypeScript, Laravel): one path per operation,
 * so two lists of the same table never clash. Used by the runtimes, OpenAPI and the adapters.
 */
export function opRoute(c: Pick<BackendContractContent, 'stateMachines'>, op: Operation) {
  const kind = opKind(c, op);
  const base = `/api/v1/${snake(op.id).replace(/_/g, '-')}`;
  const withId = kind === 'transition' || kind === 'update';
  return {
    kind,
    method: op.kind === 'query' ? ('GET' as const) : ('POST' as const),
    /** Runtime form (`:id`). */
    path: withId ? `${base}/:id` : base,
    /** OpenAPI form (`{id}`). */
    openapi: withId ? `${base}/{id}` : base,
  };
}
