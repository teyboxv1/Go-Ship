import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { ownServer } from './openapi-server';

type C = BackendContractContent;
type Json = Record<string, unknown>;

/** Path, paging and header parameters of one operation, per transport. */
export function parameters(c: C, op: Operation, path: string, method: string): Json[] {
  const out: Json[] = [];
  if (path.includes('{id}'))
    out.push({
      name: 'id',
      in: 'path',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    });
  if (op.transport === 'table' && method === 'patch')
    out.push({
      name: 'id',
      in: 'query',
      required: false,
      description: 'PostgREST filter, e.g. eq.<uuid>',
      schema: { type: 'string' },
    });
  if (op.pagination === 'cursor') {
    out.push({
      name: 'limit',
      in: 'query',
      schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    });
    out.push(
      op.transport === 'table'
        ? { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 } }
        : { name: 'cursor', in: 'query', schema: { type: 'string' } },
    );
  }
  // An own server replays a repeated create; a move or update is safe to repeat as it is.
  const own = ownServer(c);
  if (
    op.idempotent &&
    op.kind === 'command' &&
    op.transport !== 'rpc' &&
    (!own || op.effect === 'create')
  )
    out.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: !own,
      schema: { type: 'string', format: 'uuid' },
    });
  if (c.target === 'laravel' && method === 'post')
    out.push({
      name: 'X-XSRF-TOKEN',
      in: 'header',
      required: true,
      description: 'The value of the XSRF-TOKEN cookie (from /sanctum/csrf-cookie), URL-decoded.',
      schema: { type: 'string' },
    });
  return out;
}
