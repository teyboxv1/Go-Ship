import type {
  BackendContractContent,
  ContractEntity,
  ContractField,
  Operation,
} from '@go-ship/schemas';
import { linkedRows } from './linked-rows';
import { deny, rowGuard } from './rpc-guards';
import { cast } from './rpc-parts';
import { q } from './sql';

/*
 * Snapshots (a line's name or price at the time of sale) are copied from the linked row, never
 * sent. A database function runs as its owner (no RLS), so it copies only from a row the caller
 * may read: an unpublished product can neither be ordered nor its name and price learnt through
 * the order (C2-C bypass audit; the runtimes check the same).
 */

type C = BackendContractContent;
type Input = { key: string; field: ContractField };

export interface SnapshotSql {
  cols: { col: string; expr: string }[];
  /** Refuses the write when a linked row is not one the caller may read (before the insert). */
  checks: string[];
}

/** Rows of `parent` the caller may read, as SQL on `p` (guests' rows for public operations). */
function readable(c: C, op: Operation, parent: ContractEntity): string {
  const signedIn = rowGuard(c, parent, op.roles, 'read', 'p');
  if (op.exposure !== 'public') return signedIn;
  const guest = rowGuard(c, parent, ['anon'], 'read', 'p', c.policies, false);
  return `(auth.uid() is not null and (${signedIn})) or (auth.uid() is null and (${guest}))`;
}

/** Refuses the write when the row `id` links to is not one the caller may read. */
export function hiddenCheck(
  c: C,
  op: Operation,
  parent: ContractEntity,
  id: string,
  list?: string,
) {
  const hidden = `${id} is not null and not exists (select 1 from public.${q(parent.table)} p where p.id = ${id} and (${readable(c, op, parent)}))`;
  return [
    list
      ? `  if exists (select 1 from jsonb_array_elements(${list}) as item where ${hidden}) then`
      : `  if ${hidden} then`,
    ...deny(`Not found: a ${parent.name} you may not see`),
    `  end if;`,
  ];
}

/**
 * C2-D: checks for the references of `e` the operation's write policies do not check (a
 * reservation's equipment, an offer's listing), except keys in `done` (already checked).
 */
export function linkChecks(
  c: C,
  op: Operation,
  e: ContractEntity,
  inputs: Input[],
  done: Set<string> = new Set(),
  src?: string,
  list?: string,
): string[] {
  return linkedRows(c, op)
    .filter((l) => l.entity === e.name && !done.has(l.key))
    .flatMap((l) => {
      const input = inputs.find((i) => i.key === l.key);
      const parent = c.entities.find((x) => x.name === l.target);
      if (!input || !parent) return [];
      done.add(l.key);
      return hiddenCheck(c, op, parent, cast(e, input.field, input.key, src), list);
    });
}

/**
 * Snapshot columns of `e` not in `taken`, copied from the row its input links to. `src` is the
 * JSON the inputs come from; `list` the JSON array of lines (each `item`) when `e` is a line.
 * Its checks also cover every other reference the write policies do not check (C2-D).
 */
export function snapshotSql(
  c: C,
  op: Operation,
  e: ContractEntity,
  inputs: Input[],
  taken: string[],
  src?: string,
  list?: string,
): SnapshotSql {
  const out: SnapshotSql = { cols: [], checks: [] };
  const checked = new Set<string>();
  for (const f of e.fields.filter((x) => x.snapshotOf && !taken.includes(x.column))) {
    const [source, sourceField] = f.snapshotOf!.split('.');
    const parent = c.entities.find((x) => x.name === source);
    const from = parent?.fields.find((x) => x.name === sourceField);
    const link = inputs.find((i) => i.field.type === 'ref' && i.field.ref === source);
    if (!parent || !from || !link) continue;
    const id = cast(e, link.field, link.key, src);
    out.cols.push({
      col: f.column,
      expr: `(select p.${q(from.column)} from public.${q(parent.table)} p where p.id = ${id})`,
    });
    if (checked.has(link.key)) continue;
    checked.add(link.key);
    out.checks.push(...hiddenCheck(c, op, parent, id, list));
  }
  out.checks.push(...linkChecks(c, op, e, inputs, checked, src, list));
  return out;
}
