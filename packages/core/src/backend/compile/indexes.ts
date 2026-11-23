import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';

export interface PlannedIndex {
  name: string;
  table: string;
  columns: string[];
  /** Partial index: only rows matching these fixed values (`status = 'live'`). */
  where: { column: string; value: string }[];
  /** Why it exists: a query pattern id, or `fk`/`owner` for joins and access checks. */
  reason: string;
}

const covered = (have: string[][], cols: string[]) =>
  have.some((h) => cols.every((c, i) => h[i] === c));

const ownerOf = (e: ContractEntity) => /\.(\w+)$/.exec(e.owner.path.split('→')[0]!.trim())?.[1];

/**
 * Indexes from real access paths, not "every column" (Phase 2, §1 #4): one per query pattern
 * (filters, then sort), plus link and owner columns used in joins and row-level security.
 * - A list of a user's own rows ("my orders, newest first") puts the owner column first, because
 *   row-level security always filters by it — but not a staff list of everyone's rows (S5 gap 34).
 * - A fixed filter (`status = 'live'`) becomes a partial index over just that slice.
 * An index whose columns are a prefix of a unique group or a wider index is dropped as a duplicate.
 */
export function planIndexes(
  c: Pick<BackendContractContent, 'entities' | 'queryPatterns'> &
    Partial<Pick<BackendContractContent, 'operations' | 'roles'>>,
) {
  // A staff list of everyone's rows (admin: all orders by status) is not filtered by an owner.
  const staffOnly = (opId: string) => {
    const op = c.operations?.find((o) => o.id === opId);
    const staff = (r: string) =>
      c.roles?.some((x) => x.name === r && (x.auth === 'staff' || x.auth === 'admin'));
    return !!op && op.roles.length > 0 && op.roles.every(staff);
  };
  const byTable = new Map<string, PlannedIndex[]>();
  const skipped: PlannedIndex[] = [];
  const entity = (name: string) => c.entities.find((e) => e.name === name);
  const add = (
    e: ContractEntity,
    columns: string[],
    reason: string,
    where: PlannedIndex['where'] = [],
  ) => {
    const cols = columns.filter(
      (x) => e.fields.some((f) => f.column === x) || x === 'created_at' || x === 'updated_at',
    );
    if (!cols.length) return;
    const list = byTable.get(e.table) ?? [];
    const suffix = where.length ? `_${where.map((w) => `${w.column}_${w.value}`).join('_')}` : '';
    const ix: PlannedIndex = {
      name: `${e.table}_${cols.join('_')}${suffix}_idx`,
      table: e.table,
      columns: cols,
      where,
      reason,
    };
    // Partial indexes only duplicate other partial indexes on the same slice.
    const peers = list.filter((i) => JSON.stringify(i.where) === JSON.stringify(where));
    const taken = [...(where.length ? [] : [...e.uniques, ['id']]), ...peers.map((i) => i.columns)];
    if (covered(taken, cols)) skipped.push(ix);
    else list.push(ix);
    byTable.set(e.table, list);
  };
  // Widest first, so narrower ones become prefixes of them.
  const patterns = [...c.queryPatterns].sort(
    (a, b) => b.filter.length + b.sort.length - (a.filter.length + a.sort.length),
  );
  for (const p of patterns) {
    const e = entity(p.entity);
    if (!e) continue;
    const owner = e.owner.via === 'self' ? ownerOf(e) : undefined;
    // (A profile row's owner is its own id — the primary key already covers it.)
    const lead =
      owner && owner !== 'id' && !p.filter.includes(owner) && !staffOnly(p.by) ? [owner] : [];
    add(e, [...new Set([...lead, ...p.filter, ...p.sort])], p.id, p.where ?? []);
  }
  for (const e of c.entities) {
    for (const f of e.fields.filter((x) => x.type === 'ref')) add(e, [f.column], 'fk');
    const owner = ownerOf(e);
    if (e.owner.via !== 'none' && owner && owner !== 'id') add(e, [owner], 'owner');
  }
  return { indexes: [...byTable.values()].flat(), skipped };
}
