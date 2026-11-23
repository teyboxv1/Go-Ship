import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { snake } from '../names';
import { lit, q } from './sql';

/* Totals for a dashboard on Supabase: a read-only function that runs as the caller (RLS applies). */

type C = BackendContractContent;

/**
 * `get_analytics()` for `Order: sum totalSar; count; group status; by getAnalytics`: one row per
 * group with `count` and `<column>_sum`. It runs with the caller's rights (security invoker),
 * so row-level security decides which rows are counted — a shopper's totals are their own.
 */
export function totalsRpc(c: C, op: Operation): { name: string; sql: string } | null {
  const p = c.queryPatterns.find((x) => x.by === op.id && x.aggregate);
  const e = p && c.entities.find((x) => x.name === p.entity);
  if (!p?.aggregate || !e) return null;
  const a = p.aggregate;
  const picks = [
    ...a.group.map(q),
    ...(a.count ? ['count(*)::int as count'] : []),
    ...a.sum.map((col) => `coalesce(sum(${q(col)}), 0) as ${q(`${col}_sum`)}`),
  ];
  const where = p.where.length
    ? ` where ${p.where.map((w) => `${q(w.column)} = ${lit(w.value)}`).join(' and ')}`
    : '';
  const group = a.group.length
    ? ` group by ${a.group.map(q).join(', ')} order by ${a.group.map(q).join(', ')}`
    : '';
  const name = snake(op.id);
  const roles = op.exposure === 'public' ? 'anon, authenticated' : 'authenticated';
  const sql = [
    `-- ${op.id}: ${op.source} (totals; row-level security decides which rows count)`,
    `create or replace function public.${q(name)}(payload jsonb default '{}'::jsonb, idempotency_key text default null)`,
    `returns jsonb language sql stable security invoker set search_path = public as $$`,
    `  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from (`,
    `    select ${picks.join(', ')} from public.${q(e.table)}${where}${group}`,
    `  ) t;`,
    `$$;`,
    `revoke all on function public.${q(name)}(jsonb, text) from public;`,
    `grant execute on function public.${q(name)}(jsonb, text) to ${roles};`,
  ].join('\n');
  return { name, sql };
}
