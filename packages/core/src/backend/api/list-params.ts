import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { listQuery } from '../stacks/typescript/list-query';

/*
 * V1: what an own-server list accepts and returns, exactly as the TypeScript and Laravel runtimes
 * read it (every query there is a list: `{ items, nextCursor }`, filtered by `?key=`, ranges by
 * `?keyMin=` / `?keyMax=`, search by `?q=`, sort by `?sort=key` or `?sort=-key`).
 */

type Json = Record<string, unknown>;

const TYPE: Record<string, Json> = {
  int: { type: 'integer' },
  money: { type: 'integer' },
  numeric: { type: 'number' },
  bool: { type: 'boolean' },
  uuid: { type: 'string', format: 'uuid' },
  ref: { type: 'string', format: 'uuid' },
  date: { type: 'string', format: 'date' },
  timestamptz: { type: 'string', format: 'date-time' },
};

/** The own-server list's query parameters. */
export function listParams(c: BackendContractContent, op: Operation, e: ContractEntity): Json[] {
  const q = listQuery(c, op, e);
  const param = (name: string, schema: Json, description?: string): Json => ({
    name,
    in: 'query',
    required: false,
    schema,
    ...(description ? { description } : {}),
  });
  const out = q.filters.flatMap((f) => {
    const schema = TYPE[f.type] ?? { type: 'string' };
    if (f.match === 'range')
      return [param(f.key, schema), param(`${f.key}Min`, schema), param(`${f.key}Max`, schema)];
    return [
      param(f.key, schema, f.match === 'contains' ? 'contains (case-insensitive)' : undefined),
    ];
  });
  if (q.search.length) out.push(param('q', { type: 'string' }, `search in ${q.search.join(', ')}`));
  if (q.sort.length)
    out.push(param('sort', { type: 'string', enum: q.sort.flatMap((s) => [s.key, `-${s.key}`]) }));
  return out;
}

/** The filter keys a frontend call may send (for the adapter map). */
export const listKeys = (c: BackendContractContent, op: Operation, e: ContractEntity) =>
  listParams(c, op, e).map((p) => String(p.name));

/** `{ items, nextCursor }`: the shape every own-server list returns. */
export const listPage = (item: Json): Json => ({
  type: 'object',
  properties: {
    items: { type: 'array', items: item },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
});
