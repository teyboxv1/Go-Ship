import type {
  BackendContractContent,
  ContractEntity,
  ContractField,
  Operation,
} from '@go-ship/schemas';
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

/**
 * Snapshot columns of `e` not in `taken`, copied from the row its input links to. `src` is the
 * JSON the inputs come from; `list` the JSON array of lines (each `item`) when `e` is a line.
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
    const hidden = `${id} is not null and not exists (select 1 from public.${q(parent.table)} p where p.id = ${id} and (${readable(c, op, parent)}))`;
    out.checks.push(
      list
        ? `  if exists (select 1 from jsonb_array_elements(${list}) as item where ${hidden}) then`
        : `  if ${hidden} then`,
      ...deny(`Not found: a ${parent.name} you may not see`),
      `  end if;`,
    );
  }
  return out;
}
