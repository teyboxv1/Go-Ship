import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';

export interface PlannedIndex {
  table: string;
  columns: string[];
  /** Why it exists: a query pattern id, or `fk`/`owner` for joins and access checks. */
  reason: string;
}

const covered = (have: string[][], cols: string[]) =>
  have.some((h) => cols.every((c, i) => h[i] === c));

/**
 * Indexes from real access paths, not "every column" (Phase 2, §1 #4): one per query pattern
 * (filters, then sort), plus link and owner columns used in joins and row-level security.
 * An index whose columns are a prefix of a unique group or a wider index is dropped as a duplicate.
 */
export function planIndexes(c: Pick<BackendContractContent, 'entities' | 'queryPatterns'>) {
  const byTable = new Map<string, PlannedIndex[]>();
  const skipped: PlannedIndex[] = [];
  const entity = (name: string) => c.entities.find((e) => e.name === name);
  const add = (e: ContractEntity, columns: string[], reason: string) => {
    const cols = columns.filter((x) => e.fields.some((f) => f.column === x) || x === 'created_at');
    if (!cols.length) return;
    const list = byTable.get(e.table) ?? [];
    const taken = [...e.uniques, ...list.map((i) => i.columns), ['id']];
    if (covered(taken, cols)) skipped.push({ table: e.table, columns: cols, reason });
    else list.push({ table: e.table, columns: cols, reason });
    byTable.set(e.table, list);
  };
  // Widest first, so narrower ones become prefixes of them.
  const patterns = [...c.queryPatterns].sort(
    (a, b) => b.filter.length + b.sort.length - (a.filter.length + a.sort.length),
  );
  for (const q of patterns) {
    const e = entity(q.entity);
    if (e) add(e, [...new Set([...q.filter, ...q.sort])], q.id);
  }
  for (const e of c.entities) {
    for (const f of e.fields.filter((x) => x.type === 'ref')) add(e, [f.column], 'fk');
    const owner = /\.(\w+)$/.exec(e.owner.path.split('→')[0]!.trim())?.[1];
    if (e.owner.via !== 'none' && owner) add(e, [owner], 'owner');
  }
  return { indexes: [...byTable.values()].flat(), skipped };
}
