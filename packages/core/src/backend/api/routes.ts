import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { snake } from '../names';

export type OpKind = 'list' | 'create' | 'transition' | 'update' | 'delete';

/** What an operation does, from its declared effect (C1): list, create, move a status, update or delete. */
export function opKind(_c: Pick<BackendContractContent, 'stateMachines'>, op: Operation): OpKind {
  return op.effect === 'read' ? 'list' : op.effect;
}

/**
 * The HTTP route of an operation on an own server (TypeScript, Laravel): one path per operation,
 * so two lists of the same table never clash. Used by the runtimes, OpenAPI and the adapters.
 */
export function opRoute(c: Pick<BackendContractContent, 'stateMachines'>, op: Operation) {
  const kind = opKind(c, op);
  const base = `/api/v1/${snake(op.id).replace(/_/g, '-')}`;
  const withId = kind === 'transition' || kind === 'update' || kind === 'delete';
  return {
    kind,
    method: op.kind === 'query' ? ('GET' as const) : ('POST' as const),
    /** Runtime form (`:id`). */
    path: withId ? `${base}/:id` : base,
    /** OpenAPI form (`{id}`). */
    openapi: withId ? `${base}/{id}` : base,
  };
}
