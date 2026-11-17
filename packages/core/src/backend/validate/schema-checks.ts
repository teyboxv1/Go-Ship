import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { planIndexes } from '../compile/indexes';
import { snake } from '../names';
import { finding, okIfEmpty, type Pass } from './finding';

/**
 * Pass 9 — suspected normalization problems. 3NF cannot be proven from names, so these are
 * judgment calls: multi-valued columns and copies of another table's attribute. (Missing
 * primary keys and many-to-many links are already handled when tables are derived.)
 */
export const normalization: Pass = (c) => {
  const out: ValidationFinding[] = [];
  for (const e of c.entities) {
    if (!e.fields.some((f) => f.column === 'id' && f.type === 'uuid'))
      out.push(finding(9, 'no-pk', 'failed', `${e.name} has no uuid primary key.`, e.name));
    for (const f of e.fields) {
      if (f.type === 'jsonb' && /multi-valued/.test(f.notes))
        out.push(
          finding(
            9,
            'multi-valued',
            'judgment',
            `${e.name}.${f.name} holds a list; a child table is usually better if you filter by it.`,
            e.name,
          ),
        );
      if (f.snapshotOf) continue;
      for (const r of e.fields.filter((x) => x.type === 'ref')) {
        const parent = c.entities.find((p) => p.name === r.ref);
        const prefix = snake(r.name.replace(/Id$/, ''));
        const copied = parent?.fields.find(
          (pf) =>
            pf.column !== 'id' &&
            (f.column === `${prefix}_${pf.column}` ||
              f.column === `${snake(parent.name)}_${pf.column}`),
        );
        if (copied)
          out.push(
            finding(
              9,
              'transitive',
              'judgment',
              `${e.name}.${f.name} copies ${parent!.name}.${copied.name}; read it through ${r.name} unless it is a snapshot on purpose.`,
              e.name,
            ),
          );
      }
    }
  }
  return {
    findings: okIfEmpty(
      9,
      'normal',
      'No repeating groups or copied attributes found (3NF is the goal; this is a heuristic check).',
      out,
    ),
  };
};

/** Pass 10 — indexes come from query patterns; duplicates are dropped and reported. */
export const indexes: Pass = (c) => {
  const out: ValidationFinding[] = [];
  for (const q of c.queryPatterns.filter((x) => !x.filter.length && !x.sort.length))
    out.push(
      finding(
        10,
        'empty-pattern',
        'judgment',
        `Query ${q.id} on ${q.entity} has no filter or sort — what does the screen look up?`,
        q.entity,
      ),
    );
  const { indexes: planned, skipped } = planIndexes(c);
  for (const s of skipped)
    out.push(
      finding(
        10,
        'duplicate-index',
        'ok',
        `${s.table}(${s.columns.join(', ')}) is already covered by another index or unique group.`,
        s.table,
      ),
    );
  out.push(
    finding(
      10,
      'indexes',
      'ok',
      `${planned.length} indexes planned from query patterns, links and owners.`,
    ),
  );
  return { findings: out };
};

/**
 * Pass 11 — schema evolution: compared with the previous revision, a destructive change (drop a
 * table or column, change a type, make a column required) must go expand → migrate → contract.
 */
export function migrationSafety(prev: BackendContractContent | null, next: BackendContractContent) {
  if (!prev) return [finding(11, 'first', 'ok', 'First revision — nothing to migrate from.')];
  const out: ValidationFinding[] = [];
  for (const pe of prev.entities) {
    const ne = next.entities.find((e) => e.table === pe.table);
    if (!ne) {
      out.push(
        finding(
          11,
          'drop-table',
          'judgment',
          `Table ${pe.table} is gone. Keep it until its data is moved (expand → migrate → contract).`,
          pe.name,
        ),
      );
      continue;
    }
    for (const pf of pe.fields) {
      // Audit columns exist on every audited table even when they are not listed as fields.
      if (ne.audit && (pf.column === 'created_at' || pf.column === 'updated_at')) continue;
      const nf = ne.fields.find((f) => f.column === pf.column);
      if (!nf)
        out.push(
          finding(
            11,
            'drop-column',
            'judgment',
            `${pe.table}.${pf.column} is gone. Stop writing it first, drop it in a later migration.`,
            pe.name,
          ),
        );
      else if (nf.type !== pf.type)
        out.push(
          finding(
            11,
            'type-change',
            'judgment',
            `${pe.table}.${pf.column} changes ${pf.type} → ${nf.type}. Add a new column, copy, then switch.`,
            pe.name,
          ),
        );
      else if (pf.nullable && !nf.nullable)
        out.push(
          finding(
            11,
            'now-required',
            'judgment',
            `${pe.table}.${pf.column} becomes required. Fill existing rows before adding NOT NULL.`,
            pe.name,
          ),
        );
    }
  }
  return okIfEmpty(11, 'evolution', 'Changes since the last revision are additive.', out);
}
