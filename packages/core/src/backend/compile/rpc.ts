import type {
  BackendContractContent,
  ContractEntity,
  ContractField,
  Operation,
} from '@go-ship/schemas';
import { heldOperations } from '../validate/holds';
import { camel, snake } from '../names';
import { executeGrants } from './helpers-sql';
import { deny, guards, newRowCheck, rowGuard } from './rpc-guards';
import { transitionBody } from './rpc-transition';
import { deleteBody } from './rpc-delete';
import { nestedSql } from './rpc-nested';
import { linkChecks, snapshotSql } from './rpc-snapshots';
import { totalsRpc } from './rpc-totals';
import { cast, hasDefault, inputColumns } from './rpc-parts';
import { ownerColumn } from './rls';
import { PRE_DECLARE, preconditionSql } from './preconditions/rpc';
import { idempotencyLines } from './rpc-idempotency';
import { lit, q } from './sql';
import { filledExpr, triggerFills } from './invariants/fills';

type C = BackendContractContent;

export interface CompiledRpc {
  name: string;
  operation: string;
  sql: string;
  /** Every required column is filled — the function works as is (else it has TODOs). */
  complete: boolean;
  /** Payload keys that map to columns of the main table. */
  inputs: { key: string; field: ContractField }[];
  kind: 'insert' | 'transition' | 'update' | 'delete' | 'totals';
}

function body(c: C, op: Operation, e: ContractEntity) {
  // C1: the declared effect decides the body; a status move needs its own table's state machine.
  const machine =
    op.effect === 'transition'
      ? c.stateMachines.find(
          (m) => m.entity === e.name && m.transitions.some((t) => t.operation === op.id),
        )
      : undefined;
  const todos = c.invariants
    .filter((v) => v.location === op.id || v.location.startsWith(`${e.name}(`))
    .map((v) => `  -- ${v.id} (${v.source}, ${v.enforcement}): ${v.statement.replace(/\n/g, ' ')}`);
  const viaLines = new Set(nestedSql(c, op).locked);
  const locks = (op.transaction?.locks ?? [])
    .filter((n) => !viaLines.has(n))
    .map((name) => {
      const lockT = c.entities.find((x) => x.name === name);
      const ref = e.fields.find((f) => f.type === 'ref' && f.ref === name);
      const key =
        ref &&
        op.input.find(
          (k) => k === ref.name || camel(ref.column) === k || camel(ref.column) === `${k}Id`,
        );
      return lockT && key
        ? `  perform 1 from public.${q(lockT.table)} where id = (payload->>${lit(key)})::uuid for update;`
        : `  -- TODO: lock the contested ${name} row before changing it.`;
    });

  if (machine) return transitionBody(c, op, e, machine, locks, todos);

  if (op.effect === 'delete') return deleteBody(c, e, op, locks, todos);

  const inputs = inputColumns(e, op);
  if (op.effect !== 'create') {
    const sets = inputs.map((i) => `${q(i.field.column)} = ${cast(e, i.field, i.key)}`);
    return {
      kind: 'update' as const,
      complete: sets.length > 0,
      inputs,
      lines: [
        ...locks,
        // C2-D: a changed reference must name a row the caller may read.
        ...linkChecks(c, op, e, inputs),
        ...(sets.length
          ? [
              `  update public.${q(e.table)} set ${sets.join(', ')}`,
              `   where id = (payload->>'id')::uuid and (${rowGuard(c, e, op.roles, 'update')})`,
              `   returning to_jsonb(${q(e.table)}.*) into result;`,
              `  if result is null then`,
              ...deny(`Not found or not yours`),
              `  end if;`,
              ...newRowCheck(c, e, op.roles, 'update', true),
            ]
          : [`  -- TODO: what does ${op.id} change? No input maps to a column.`]),
        ...todos,
      ],
    };
  }

  const owner = e.owner.via === 'self' ? ownerColumn(e) : '';
  const nested = nestedSql(c, op);
  const cols = [
    ...nested.cols,
    ...inputs.map((i) => ({ col: i.field.column, expr: cast(e, i.field, i.key) })),
  ];
  if (owner && !cols.some((x) => x.col === owner)) cols.push({ col: owner, expr: 'auth.uid()' });
  // Snapshots (price or name at the time of sale): copied from a linked row the caller may read.
  const snapshots = snapshotSql(
    c,
    op,
    e,
    inputs,
    cols.map((x) => x.col),
  );
  cols.push(...snapshots.cols);
  const fills = triggerFills(c);
  const open = e.fields.filter((f) => !hasDefault(e, f) && !cols.some((x) => x.col === f.column));
  // C3-D3: a column a shipped derived trigger fills is the trigger's, not a TODO.
  const missing = open.filter((f) => !fills.has(`${e.name}.${f.column}`));
  for (const f of open) {
    const t = fills.get(`${e.name}.${f.column}`);
    cols.push({
      col: f.column,
      expr: t ? filledExpr(t) : `null /* TODO: set ${f.name} on the server */`,
    });
  }
  const pre = preconditionSql(c, op);
  return {
    kind: 'insert' as const,
    complete: missing.length === 0 && nested.complete,
    inputs,
    declare: [...(nested.declare ?? []), ...(pre.length ? PRE_DECLARE : [])],
    lines: [
      ...locks,
      ...todos,
      ...nested.before,
      ...snapshots.checks,
      // C3-C2: preconditions, after the link checks and before the insert.
      ...pre,
      `  insert into public.${q(e.table)} (${cols.map((x) => q(x.col)).join(', ')})`,
      `  values (${cols.map((x) => x.expr).join(', ')})`,
      `  returning to_jsonb(${q(e.table)}.*) into result;`,
      ...newRowCheck(
        c,
        e,
        op.roles,
        'create',
        !!owner && cols.find((x) => x.col === owner)?.expr === 'auth.uid()',
      ),
      ...nested.after,
    ],
  };
}

/**
 * One Postgres function per `rpc` operation, all in one transaction: sign-in and role checks,
 * idempotency, row locks, then the insert / status move / update. Functions run as their owner
 * (security definer, fixed search_path) because users cannot write server-only columns directly;
 * so every function checks who the caller is itself. TODO lines name the invariant to finish.
 */
export function compileRpcs(c: C): CompiledRpc[] {
  const held = heldOperations(c);
  return c.operations
    .filter((o) => o.transport === 'rpc' && !held.has(o.id))
    .flatMap((op): CompiledRpc[] => {
      const e = c.entities.find((x) => x.name === op.entities[0]);
      if (!e) return [];
      // Totals for a dashboard: a read-only function, not a write.
      const t = op.kind === 'query' ? totalsRpc(c, op) : null;
      if (op.kind === 'query')
        return t
          ? [{ ...t, operation: op.id, complete: true, inputs: [], kind: 'totals' as const }]
          : [];
      const name = snake(op.id);
      const b = body(c, op, e);
      const { idem, save } = idempotencyLines(op);
      const roles = op.exposure === 'public' ? ['anon', 'authenticated'] : ['authenticated'];
      const sql = [
        `-- ${op.id}: ${op.source}`,
        `create or replace function public.${q(name)}(payload jsonb, idempotency_key text default null)`,
        `returns jsonb language plpgsql security definer set search_path = '' as $$`,
        `declare result jsonb;${('declare' in b ? (b.declare ?? []) : []).map((d) => ` ${d}`).join('')}`,
        `begin`,
        ...guards(c, op),
        ...idem,
        ...b.lines,
        ...save,
        `  return result;`,
        `end $$;`,
        executeGrants(`public.${q(name)}(jsonb, text)`, roles),
      ].join('\n');
      return [
        { name, operation: op.id, sql, complete: b.complete, inputs: b.inputs, kind: b.kind },
      ];
    });
}

export { IDEMPOTENCY_SQL } from './rpc-parts';
