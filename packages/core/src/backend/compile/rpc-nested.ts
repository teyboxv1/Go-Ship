import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { cast, hasDefault, inputColumns } from './rpc-parts';
import { deny, rowGuard } from './rpc-guards';
import { ownerColumn } from './rls';
import { lit, q } from './sql';

/*
 * Database-function SQL for rows a create writes with its main row (an order's lines, its address).
 * C2-C: when confirmed grants decide a nested table's creates, every row written there is checked
 * against them, as the runtimes check each inserted row (the function runs as its owner).
 */

/** The check that each nested row is one the caller may create (grant-decided tables only). */
function nestedCheck(c: C, op: Operation, ne: ContractEntity, ids: string): string[] {
  if (!c.policies.some((p) => p.entity === ne.name && p.action === 'create' && p.grant)) return [];
  const guard = rowGuard(c, ne, op.roles, 'create', 'n');
  return [
    `  if exists (select 1 from ${ids} where not exists (select 1 from public.${q(ne.table)} n where n.id = x.id and (${guard}))) then`,
    ...deny(`Not allowed: a ${ne.name} row is outside what you may add`),
    `  end if;`,
  ];
}

type C = BackendContractContent;
interface Col {
  col: string;
  expr: string;
}

export interface NestedSql {
  declare: string[];
  /** Runs before the main insert (linked rows, line locks, "at least one line"). */
  before: string[];
  /** Runs after it (the lines, added to the result). */
  after: string[];
  /** Columns of the main row filled by a linked row (`address_id`). */
  cols: Col[];
  complete: boolean;
  /** Tables locked through the lines (`perfumes` of an order's items). */
  locked: string[];
}

/** Columns of one nested row: inputs from `src`, owner, snapshots, TODOs for the rest. */
function rowCols(c: C, ne: ContractEntity, input: string[], src: string, fixed: Col[]) {
  const cols: Col[] = [
    ...fixed,
    ...inputColumns(ne, { input }).map((i) => ({
      col: i.field.column,
      expr: cast(ne, i.field, i.key, src),
    })),
  ];
  const owner = ne.owner.via === 'self' ? ownerColumn(ne) : '';
  if (owner && !cols.some((x) => x.col === owner)) cols.push({ col: owner, expr: 'auth.uid()' });
  for (const f of ne.fields.filter((x) => x.snapshotOf && !cols.some((y) => y.col === x.column))) {
    const [source, sourceField] = f.snapshotOf!.split('.');
    const parent = c.entities.find((x) => x.name === source);
    const from = parent?.fields.find((x) => x.name === sourceField);
    const link = inputColumns(ne, { input }).find(
      (i) => i.field.type === 'ref' && i.field.ref === source,
    );
    if (parent && from && link)
      cols.push({
        col: f.column,
        expr: `(select p.${q(from.column)} from public.${q(parent.table)} p where p.id = ${cast(ne, link.field, link.key, src)})`,
      });
  }
  const missing = ne.fields.filter(
    (f) => !hasDefault(ne, f) && !cols.some((x) => x.col === f.column),
  );
  for (const f of missing)
    cols.push({ col: f.column, expr: `null /* TODO: set ${f.name} on the server */` });
  return { cols, complete: missing.length === 0 };
}

export function nestedSql(c: C, op: Operation): NestedSql {
  const out: NestedSql = {
    declare: [],
    before: [],
    after: [],
    cols: [],
    complete: true,
    locked: [],
  };
  op.nested.forEach((n, i) => {
    const ne = c.entities.find((x) => x.name === n.entity);
    if (!ne) return;
    const v = `nested_${i + 1}`;
    const json = `(payload->${lit(n.key)})`;
    if (n.link === 'parent') {
      const r = rowCols(c, ne, n.input, json, []);
      out.complete &&= r.complete;
      out.declare.push(`${v} uuid;`);
      out.before.push(
        `  insert into public.${q(ne.table)} (${r.cols.map((x) => q(x.col)).join(', ')})`,
        `  values (${r.cols.map((x) => x.expr).join(', ')})`,
        `  returning id into ${v};`,
        ...nestedCheck(c, op, ne, `(select ${v} as id) x`),
      );
      out.cols.push({ col: n.column, expr: v });
      return;
    }
    const r = rowCols(c, ne, n.input, 'item', [{ col: n.column, expr: `(result->>'id')::uuid` }]);
    out.complete &&= r.complete;
    out.declare.push(`${v} jsonb;`);
    out.before.push(
      `  if jsonb_typeof(payload->${lit(n.key)}) is distinct from 'array' or jsonb_array_length(payload->${lit(n.key)}) = 0 then`,
      `    raise exception ${lit(`Send at least one of ${n.key}`)} using errcode = '22023';`,
      `  end if;`,
    );
    for (const lock of op.transaction?.locks ?? []) {
      const lockT = c.entities.find((x) => x.name === lock);
      const ref = inputColumns(ne, { input: n.input }).find((x) => x.field.ref === lock);
      if (lockT && ref) out.locked.push(lock);
      if (lockT && ref)
        out.before.push(
          `  perform 1 from public.${q(lockT.table)} where id in (select ${cast(ne, ref.field, ref.key, 'x')} from jsonb_array_elements(payload->${lit(n.key)}) x) for update;`,
        );
    }
    out.after.push(
      `  with ins as (`,
      `    insert into public.${q(ne.table)} (${r.cols.map((x) => q(x.col)).join(', ')})`,
      `    select ${r.cols.map((x) => x.expr).join(', ')}`,
      `      from jsonb_array_elements(payload->${lit(n.key)}) as item`,
      `    returning *`,
      `  ) select coalesce(jsonb_agg(to_jsonb(ins.*)), '[]'::jsonb) into ${v} from ins;`,
      `  result := result || jsonb_build_object(${lit(n.key)}, ${v});`,
      ...nestedCheck(
        c,
        op,
        ne,
        `(select (y->>'id')::uuid as id from jsonb_array_elements(${v}) y) x`,
      ),
    );
  });
  return out;
}
