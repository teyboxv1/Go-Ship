import type { ContractEntity, ContractField, ValidationFinding } from '@go-ship/schemas';
import { ownerColumn } from '../compile/rls';
import { snake } from '../names';
import { OWNED_NAME, clone, finding, okIfEmpty, type Pass } from './finding';

/**
 * A record of something that happened (an order, a booking, their lines): copying the parent's
 * name or price into it is intentional — history must not change when the catalog does.
 */
const isRecord = (e: ContractEntity) =>
  OWNED_NAME.test(e.name) ||
  // V1 (C5): a line of something (`OrderItem`, `LineItem`), never a bare `Item` catalog table.
  /.(line|item|entry)s?$/i.test(e.name) ||
  e.fields.some((f) => f.type === 'ref' && /^Parent row/.test(f.notes));

/** The parent field this column copies: `barber_name` / `perfume_name`, or on records `name` / `unit_price`. */
function copiedFrom(
  e: ContractEntity,
  f: ContractField,
  ref: ContractField,
  parent: ContractEntity,
) {
  const prefix = snake(ref.name.replace(/Id$/, ''));
  return parent.fields.find(
    (pf) =>
      pf.column !== 'id' &&
      pf.type !== 'ref' &&
      (f.column === `${prefix}_${pf.column}` ||
        f.column === `${snake(parent.name)}_${pf.column}` ||
        (isRecord(e) && (f.column === pf.column || f.column === `unit_${pf.column}`))),
  );
}

/**
 * Pass 9 — normalization. 3NF cannot be proven from names, so this is a heuristic:
 * - a copy of a parent's attribute on a record (order line `name`, `unit_price`) is a snapshot on
 *   purpose: marked, made server-only, and filled from the parent by the functions (autofix);
 * - the same copy anywhere else is a suspected transitive dependency (judgment);
 * - lists stored in one column are a judgment; a missing primary key fails.
 */
export const normalization: Pass = (c) => {
  const out: ValidationFinding[] = [];
  const fixed = clone(c);
  for (const e of fixed.entities) {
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
      // The owner column is the signed-in user, never a copy of a parent's owner.
      const owner = e.owner.via === 'self' && f.column === ownerColumn(e);
      if (f.snapshotOf || f.derived || f.type === 'ref' || f.column === 'id' || owner) continue;
      for (const r of e.fields.filter((x) => x.type === 'ref')) {
        const parent = fixed.entities.find((p) => p.name === r.ref);
        const copied = parent && copiedFrom(e, f, r, parent);
        if (!parent || !copied) continue;
        if (isRecord(e)) {
          f.snapshotOf = `${parent.name}.${copied.name}`;
          f.serverOnly = true;
          out.push(
            finding(
              9,
              'snapshot',
              'autofix',
              `${e.name}.${f.name} keeps ${parent.name}.${copied.name} as it was at the time (copied by the server, never sent by the browser).`,
              e.name,
            ),
          );
        } else {
          out.push(
            finding(
              9,
              'transitive',
              'judgment',
              `${e.name}.${f.name} copies ${parent.name}.${copied.name}; read it through ${r.name} unless it is a snapshot on purpose.`,
              e.name,
            ),
          );
        }
        break;
      }
    }
  }
  return {
    contract: out.some((x) => x.status === 'autofix') ? fixed : undefined,
    findings: okIfEmpty(
      9,
      'normal',
      'No repeating groups or copied attributes found (3NF is the goal; this is a heuristic check).',
      out,
    ),
  };
};
