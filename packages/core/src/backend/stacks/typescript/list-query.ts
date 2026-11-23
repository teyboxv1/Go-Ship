import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { camel } from '../../names';

/* What a list operation filters on, from the contract's query patterns (no AI, no raw SQL). */

export interface ListFilter {
  /** Query-string key (`brand`; ranges read `priceMin` / `priceMax`). */
  key: string;
  column: string;
  type: string;
  /** eq = exact value · contains = text contains (any case) · range = min/max. */
  match: 'eq' | 'contains' | 'range';
}

const RANGE = new Set(['int', 'money', 'numeric', 'date', 'timestamptz']);

/**
 * A list's fixed slice (`is_published = true` — always applied), the filters a caller may pass
 * (the pattern's filter columns, plus the id and unique columns for "get one" lookups such as
 * `?slug=`), `q` = search over its text filters, and the columns it may sort by.
 */
export function listQuery(c: BackendContractContent, op: Operation, e: ContractEntity) {
  const patterns = c.queryPatterns.filter((p) => p.by === op.id && p.entity === e.name);
  const columns = [
    'id',
    ...e.fields.filter((f) => f.unique).map((f) => f.column),
    ...patterns.flatMap((p) => p.filter),
  ];
  const filters: ListFilter[] = [];
  for (const column of new Set(columns)) {
    const f = e.fields.find((x) => x.column === column);
    if (!f) continue;
    const lookup = column === 'id' || f.unique;
    filters.push({
      key: camel(column),
      column,
      type: f.type,
      match: lookup ? 'eq' : RANGE.has(f.type) ? 'range' : f.type === 'text' ? 'contains' : 'eq',
    });
  }
  const sort = [...new Set(patterns.flatMap((p) => p.sort))]
    .filter((col) => e.fields.some((f) => f.column === col) || col === 'created_at')
    .map((column) => ({ key: camel(column), column }));
  const aggregate = patterns.find((p) => p.aggregate)?.aggregate ?? null;
  return {
    where: patterns.flatMap((p) => p.where),
    /** Totals instead of rows: `{ sum: ['total_sar'], count: true, group: ['status'] }`. */
    aggregate,
    filters,
    search: filters.filter((f) => f.match === 'contains').map((f) => f.column),
    sort,
  };
}
