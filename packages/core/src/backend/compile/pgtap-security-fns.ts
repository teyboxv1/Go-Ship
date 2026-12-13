import type { ContractEntity, ContractField, Operation } from '@go-ship/schemas';
import { snake } from '../names';
import { ownerColumn } from '../resolve';
import type { PlannedCase } from '../security/cases';
import { keyOf, type Json } from './pgtap-payload';
import { EXPECT, type Probe } from './pgtap-probe';
import type { Ctx } from './pgtap-security-grants';
import { unfinishedReason, whoOf } from './pgtap-security-grants';
import { blockedState, functionStatement, tableStatement, type Action } from './pgtap-surface';
import { CAST } from './pgtap-world';
import { lit, q } from './sql';

/*
 * C2-D T-SEC-4 on Supabase: each generated database function called directly as real `anon` and
 * `authenticated` Postgres identities (its API route proves nothing about it), its definer
 * settings read from the catalog, and every held operation shown to have no function.
 */

/** A catalog check, not a call: `ok(<condition>)`. */
export interface CatalogCheck {
  condition: string;
}

const need = (x: Ctx, action: string) => x.world.needs(action) ?? undefined;

/** A value no generated fixture holds, for a column the function does not take. */
function forgedValue(c: Ctx, e: ContractEntity, f: ContractField): Json {
  const allowed = e.checks.find((x) => x.kind === 'in' && x.column === f.column)?.values;
  if (allowed?.length) return allowed[allowed.length - 1]!;
  if (f.type === 'enum') return f.enumValues?.[f.enumValues.length - 1] ?? null;
  if (f.type === 'bool') return true;
  if (f.type === 'ref') return c.world.row(f.ref ?? '', 'peer');
  if (f.type === 'uuid') return CAST.peer;
  if (f.type === 'int' || f.type === 'numeric' || f.type === 'money') return 7;
  if (f.type === 'date') return '2039-03-03';
  if (f.type === 'timestamptz') return '2039-03-03T03:00:00Z';
  if (f.type === 'jsonb') return { forged: true };
  return 'gs-forged';
}

/** A column the function does not take (server-set first), to send anyway. */
function untaken(c: Ctx, op: Operation, e: ContractEntity) {
  const free = e.fields.filter(
    (f) => !f.derived && f.column !== 'id' && f.type !== 'jsonb' && !keyOf(c.c, op, f.column),
  );
  return free.find((f) => f.serverOnly) ?? free.find((f) => f.column === ownerColumn(e)) ?? free[0];
}

const definer = (fn: string, guests: boolean) =>
  `(select p.prosecdef and 'search_path=""' = any(coalesce(p.proconfig, '{}'))` +
  ` and p.proacl is not null and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)` +
  ` and has_function_privilege('authenticated', p.oid, 'execute')` +
  ` and has_function_privilege('anon', p.oid, 'execute') = ${guests}` +
  ` from pg_proc p where p.oid = 'public.${q(fn)}(jsonb, text)'::regprocedure)`;

/** The probe of one function or held case, or why Supabase cannot run it. */
export function functionProbe(x: Ctx, k: PlannedCase, n: number): Probe | CatalogCheck | string {
  const op = x.c.operations.find((o) => o.id === k.operation)!;
  const e = x.c.entities.find((y) => y.name === op.entities[0])!;
  if (k.kind === 'held') {
    if (op.transport !== 'rpc') {
      // A held table operation: the table must refuse what it served, unless a grant still allows it.
      if (k.expect === 'allow')
        return 'other grants still allow this access on the table; the hold itself is checked on the runtimes';
      const s = tableStatement(
        x.c,
        x.world,
        e,
        k.action as Action,
        { row: 'base', n },
        undefined,
        false,
        true,
      );
      return typeof s === 'string'
        ? s
        : { who: whoOf(k), ...s, expect: EXPECT.denyTable, needs: need(x, s.action) };
    }
    return {
      condition: `not exists (select 1 from pg_proc where proname = ${lit(snake(op.id))} and pronamespace = 'public'::regnamespace)`,
    };
  }
  const fn = x.fns.get(op.id)!;
  if (k.kind === 'fn-definer')
    return { condition: definer(fn, op.exposure === 'public' && x.c.auth.guestAllowed) };
  const t = { row: k.row, n, links: k.link ? { [k.link.target]: k.link.row } : undefined };
  const who = whoOf(k);
  const plain = (extra: Record<string, Json> = {}, state?: string) =>
    functionStatement(x.c, x.world, op, fn, t, extra, state);
  if (k.kind === 'fn-precondition') {
    const state = blockedState(x.c, op);
    if (!state) return 'every state of the machine may make this move';
    const s = plain({}, state);
    return typeof s === 'string'
      ? s
      : { who, ...s, expect: EXPECT.denyFunction, needs: need(x, s.action) };
  }
  if (k.kind === 'fn-forged-identity' || k.kind === 'fn-unpermitted-field') {
    const f =
      k.kind === 'fn-forged-identity'
        ? e.fields.find((y) => y.column === ownerColumn(e))
        : untaken(x, op, e);
    if (!f) return 'the function takes every column of the table';
    const value = k.kind === 'fn-forged-identity' ? CAST.peer : forgedValue(x, e, f);
    const s = plain({ [keyOf(x.c, op, f.column) ?? f.name]: value, [f.column]: value });
    if (typeof s === 'string') return s;
    const watch = `select count(*) from public.${q(e.table)} where ${q(f.column)}::text = ${lit(String(value))}`;
    return (
      unfinishedReason(x, s.action, EXPECT.denyUnchanged) ?? {
        who,
        ...s,
        watch,
        expect: EXPECT.denyUnchanged,
        needs: need(x, s.action),
      }
    );
  }
  const s = plain();
  if (typeof s === 'string') return s;
  const expect = k.expect === 'allow' ? EXPECT.allow : EXPECT.denyFunction;
  return unfinishedReason(x, s.action, expect) ?? { who, ...s, expect, needs: need(x, s.action) };
}
