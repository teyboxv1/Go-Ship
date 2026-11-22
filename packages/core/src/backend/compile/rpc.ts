import type {
  BackendContractContent,
  ContractEntity,
  ContractField,
  Operation,
} from '@go-ship/schemas';
import { camel, snake } from '../names';
import { nestedSql } from './rpc-nested';
import { cast, hasDefault, inputColumns } from './rpc-parts';
import { ownExpr, ownerColumn } from './rls';
import { lit, q } from './sql';

type C = BackendContractContent;

const CREATE = /^(create|add|place|book|make|submit|register|start|request|reserve)/i;

export interface CompiledRpc {
  name: string;
  operation: string;
  sql: string;
  /** Every required column is filled — the function works as is (else it has TODOs). */
  complete: boolean;
  /** Payload keys that map to columns of the main table. */
  inputs: { key: string; field: ContractField }[];
  kind: 'insert' | 'transition' | 'update';
}

const staffRole = (c: C, name: string) =>
  c.roles.some((r) => r.name === name && (r.auth === 'staff' || r.auth === 'admin'));
const userRole = (c: C, name: string) => c.roles.some((r) => r.name === name && r.auth === 'user');

/** Who may act on an existing row: staff by role, users only on rows they own. */
function rowGuard(c: C, e: ContractEntity, roles: string[]): string {
  const parts = roles.map((r) =>
    staffRole(c, r)
      ? `public.has_role(${lit(r)})`
      : userRole(c, r)
        ? `(${ownExpr(c, e)})`
        : 'false',
  );
  return parts.length ? [...new Set(parts)].join(' or ') : 'false';
}

const deny = (msg: string, code = '42501') => [
  `    raise exception ${lit(msg)} using errcode = ${lit(code)};`,
];

function guards(c: C, op: Operation): string[] {
  const out: string[] = [];
  if (op.exposure !== 'public')
    out.push(`  if auth.uid() is null then`, ...deny('Sign in first'), `  end if;`);
  if (op.roles.length && op.roles.every((r) => staffRole(c, r)))
    out.push(
      `  if not (${op.roles.map((r) => `public.has_role(${lit(r)})`).join(' or ')}) then`,
      ...deny(`Only ${op.roles.join(' or ')} can do this`),
      `  end if;`,
    );
  return out;
}

function body(c: C, op: Operation, e: ContractEntity) {
  const machine = c.stateMachines.find(
    (m) => m.entity === e.name && m.transitions.some((t) => t.operation === op.id),
  );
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

  if (machine) {
    const moves = machine.transitions.filter((t) => t.operation === op.id);
    const to = moves[0]!.to;
    const same = moves.filter((t) => t.to === to);
    return {
      kind: 'transition' as const,
      complete: true,
      inputs: [],
      lines: [
        ...locks,
        `  update public.${q(e.table)} set ${q(machine.field)} = ${lit(to)}`,
        `   where id = (payload->>'id')::uuid`,
        `     and ${q(machine.field)} in (${same.map((t) => lit(t.from)).join(', ')})`,
        `     and (${rowGuard(c, e, [...new Set(same.map((t) => t.by))])})`,
        `   returning to_jsonb(${q(e.table)}.*) into result;`,
        `  if result is null then`,
        ...deny(`Not allowed: this ${e.name} cannot move to ${to} now, or not by you`, 'P0001'),
        `  end if;`,
        ...todos,
      ],
    };
  }

  const inputs = inputColumns(e, op);
  if (!CREATE.test(op.id)) {
    const sets = inputs.map((i) => `${q(i.field.column)} = ${cast(e, i.field, i.key)}`);
    return {
      kind: 'update' as const,
      complete: sets.length > 0,
      inputs,
      lines: [
        ...locks,
        sets.length
          ? `  update public.${q(e.table)} set ${sets.join(', ')}\n   where id = (payload->>'id')::uuid and (${rowGuard(c, e, op.roles)})\n   returning to_jsonb(${q(e.table)}.*) into result;\n  if result is null then\n${deny(`Not found or not yours`, 'P0002').join('\n')}\n  end if;`
          : `  -- TODO: what does ${op.id} change? No input maps to a column.`,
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
  // Snapshots (price or name at the time of sale) are copied from the linked row, never sent.
  for (const f of e.fields.filter((x) => x.snapshotOf && !cols.some((c) => c.col === x.column))) {
    const [source, sourceField] = f.snapshotOf!.split('.');
    const parent = c.entities.find((x) => x.name === source);
    const from = parent?.fields.find((x) => x.name === sourceField);
    const link = inputs.find((i) => i.field.type === 'ref' && i.field.ref === source);
    if (parent && from && link)
      cols.push({
        col: f.column,
        expr: `(select p.${q(from.column)} from public.${q(parent.table)} p where p.id = ${cast(e, link.field, link.key)})`,
      });
  }
  const missing = e.fields.filter(
    (f) => !hasDefault(e, f) && !cols.some((x) => x.col === f.column),
  );
  for (const f of missing)
    cols.push({ col: f.column, expr: `null /* TODO: set ${f.name} on the server */` });
  return {
    kind: 'insert' as const,
    complete: missing.length === 0 && nested.complete,
    inputs,
    declare: nested.declare,
    lines: [
      ...locks,
      ...todos,
      ...nested.before,
      `  insert into public.${q(e.table)} (${cols.map((x) => q(x.col)).join(', ')})`,
      `  values (${cols.map((x) => x.expr).join(', ')})`,
      `  returning to_jsonb(${q(e.table)}.*) into result;`,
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
  return c.operations
    .filter((o) => o.transport === 'rpc')
    .flatMap((op) => {
      const e = c.entities.find((x) => x.name === op.entities[0]);
      if (!e) return [];
      const name = snake(op.id);
      const b = body(c, op, e);
      const idem = op.idempotent
        ? [
            `  if idempotency_key is not null then`,
            `    select response into result from public.idempotency_keys`,
            `     where key = idempotency_key and operation = ${lit(op.id)} and user_id is not distinct from auth.uid();`,
            `    if found then return result; end if;`,
            `  end if;`,
          ]
        : [];
      const save = op.idempotent
        ? [
            `  if idempotency_key is not null then`,
            `    insert into public.idempotency_keys (key, operation, user_id, response)`,
            `    values (idempotency_key, ${lit(op.id)}, auth.uid(), result);`,
            `  end if;`,
          ]
        : [];
      const roles = op.exposure === 'public' ? 'anon, authenticated' : 'authenticated';
      const sql = [
        `-- ${op.id}: ${op.source}`,
        `create or replace function public.${q(name)}(payload jsonb, idempotency_key text default null)`,
        `returns jsonb language plpgsql security definer set search_path = public as $$`,
        `declare result jsonb;${('declare' in b ? (b.declare ?? []) : []).map((d) => ` ${d}`).join('')}`,
        `begin`,
        ...guards(c, op),
        ...idem,
        ...b.lines,
        ...save,
        `  return result;`,
        `end $$;`,
        `revoke all on function public.${q(name)}(jsonb, text) from public;`,
        `grant execute on function public.${q(name)}(jsonb, text) to ${roles};`,
      ].join('\n');
      return [
        { name, operation: op.id, sql, complete: b.complete, inputs: b.inputs, kind: b.kind },
      ];
    });
}

export { IDEMPOTENCY_SQL } from './rpc-parts';
