import type { ContractEntity, ContractField, Operation } from '@go-ship/schemas';
import { camel } from '../names';
import { ownerColumn } from './rls';
import { lit } from './sql';

/* Small helpers for compiled database functions: payload casts, input mapping, defaults. */

const CASTS: Partial<Record<ContractField['type'], string>> = {
  uuid: 'uuid',
  ref: 'uuid',
  int: 'integer',
  money: 'bigint',
  numeric: 'numeric',
  bool: 'boolean',
  date: 'date',
  timestamptz: 'timestamptz',
};

/** `payload->>'key'` cast to the column type; `src` is another JSON value (a line of a list). */
export function cast(e: ContractEntity, f: ContractField, key: string, src = 'payload') {
  if (f.type === 'jsonb') return `${src}->${lit(key)}`;
  const v = `${src}->>${lit(key)}`;
  const t = CASTS[f.type];
  return t ? `(${v})::${t}` : v;
}

/** Payload keys → columns of the main table (`barber` → `barber_id`). */
export function inputColumns(e: ContractEntity, op: Pick<Operation, 'input'>) {
  return op.input
    .map((key) => ({
      key,
      field: e.fields.find(
        (f) => f.name === key || camel(f.column) === key || camel(f.column) === `${key}Id`,
      ),
    }))
    .filter(
      (x): x is { key: string; field: ContractField } => !!x.field && x.field.column !== 'id',
    );
}

export const hasDefault = (e: ContractEntity, f: ContractField) =>
  f.column === 'id' ||
  f.nullable ||
  f.type === 'bool' ||
  (f.type === 'enum' && !!f.enumValues?.length) ||
  (e.owner.via === 'self' && f.column === ownerColumn(e)) ||
  // Calculated by the database itself (generated column or a synced count/sum).
  !!f.derived;

/** Written only by the functions above (no grants): a replayed request returns the first answer. */
export const IDEMPOTENCY_SQL = `create table if not exists public.idempotency_keys (
  key text not null,
  operation text not null,
  user_id uuid,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (key, operation)
);
alter table public.idempotency_keys enable row level security;
revoke all on public.idempotency_keys from public, anon, authenticated;`;
