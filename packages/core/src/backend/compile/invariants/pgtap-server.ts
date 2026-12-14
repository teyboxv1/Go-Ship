import { copyRow, USER_B } from '../pgtap-fixtures';
import { lit, q } from '../sql';
import { ident } from './names';
import { direct, lives, throws, type Ctx } from './tap';
import type { CapacityArtifact, DerivedArtifact, InvArtifact } from './types';

/*
 * `[INV-n]` pgTAP cases of the C3-C1 trigger rules (plan §3.2, §9). Writes run as the table owner
 * (the path a Go Ship function takes); the direct cases run as signed-in user B, who owns every
 * fixture row. Each case proves behaviour (counter values, filled columns), not trigger presence.
 */

type Cap = InvArtifact & CapacityArtifact;
type Der = InvArtifact & DerivedArtifact;

const is = (got: string, want: string, name: string) =>
  `select is((${got}), (${want}), ${lit(name)});`;

/** The function whose comment carries the marker (every C3-C1 artifact has one). */
export const serverFunction = (a: Cap | Der) =>
  a.kind === 'derived' && a.source.as === 'total' ? ident(`${a.name}_sync`) : a.name;

/** The parent's counter as SQL, and a statement that sets it (owner path). */
function counter(a: Cap, parentId: string) {
  const col = 'column' in a.limit ? q(a.limit.column) : null;
  const where = `from public.${q(a.parentTable)} where id = ${lit(parentId)}`;
  return {
    col,
    read: col ? `select ${col} ${where}` : null,
    set: (n: number) =>
      col ? `update public.${q(a.parentTable)} set ${col} = ${n} where id = ${lit(parentId)}` : '',
  };
}

export function capacityTests(a: Cap, x: Ctx, parentId: string): string[] {
  const k = counter(a, parentId);
  if (a.model !== 'remaining' || !k.read) return [];
  const line = (n: number) =>
    copyRow(x.e, x.id, x.fresh(), {
      [a.link]: lit(parentId),
      ...(a.quantity ? { [a.quantity]: String(n) } : {}),
    });
  const quantity = a.quantity ? 2 : 1;
  const out = [
    lives(k.set(quantity), `${x.tag} setup: ${a.parentTable}.${k.col} = ${quantity}`),
    throws(
      a.quantity ? line(quantity + 1) : `${line(1)}; ${line(1)}`,
      '23514',
      `${x.tag} more than is left is refused`,
    ),
    is(k.read, String(quantity), `${x.tag} a refused write takes nothing`),
    lives(line(quantity), `${x.tag} exactly what is left is taken`),
    is(k.read, '0', `${x.tag} the counter is taken atomically to 0`),
    throws(line(1), '23514', `${x.tag} the last unit is never taken twice`),
  ];
  if (a.quantity) {
    out.push(
      lives(k.set(3), `${x.tag} setup: ${a.parentTable}.${k.col} = 3`),
      throws(`${line(2)}; ${line(2)}`, '23514', `${x.tag} two lines over one row cannot oversell`),
      is(k.read, '3', `${x.tag} the whole failed write is rolled back`),
      throws(line(0), '23514', `${x.tag} a quantity must be positive`),
      throws(
        `update public.${q(a.table)} set ${q(a.quantity)} = ${q(a.quantity)} + 1 where id = ${lit(x.id)}`,
        '23514',
        `${x.tag} an active row's quantity cannot change`,
      ),
    );
  }
  out.push(
    throws(
      `delete from public.${q(a.table)} where id = ${lit(x.id)}`,
      '23514',
      `${x.tag} an active row cannot be deleted (capacity is never handed back silently)`,
    ),
    // C3-F: test names are identities; this setup differs from the first by what it is for.
    lives(k.set(1), `${x.tag} setup: ${a.parentTable}.${k.col} = 1 for the direct path`),
    direct(
      `update public.${q(a.parentTable)} set ${k.col} = ${k.col} + 1000 where id = ${lit(parentId)}`,
      is(k.read, '1', `${x.tag} a direct write never raises the counter`),
    ),
    direct(line(1), is(k.read, '1', `${x.tag} a direct insert never takes capacity`)),
  );
  return out;
}

export function derivedTests(a: Der, x: Ctx, prep: string[]): string[] {
  if (a.source.as !== 'snapshot') return [];
  const s = a.source;
  const fresh = x.fresh();
  const col = `${a.table}.${a.column}`;
  const source = `select s.${q(s.column)} from public.${q(s.table)} s join public.${q(a.table)} c on s.id = c.${q(s.link)} where c.id = ${lit(fresh)}`;
  const differs = `select count(*) from public.${q(a.table)} c join public.${q(s.table)} s on s.id = c.${q(s.link)} where c.${q(a.column)} is distinct from s.${q(s.column)}`;
  return [
    ...prep.map((p, i) =>
      lives(p, `${x.tag} setup: enough left for the copies${prep.length > 1 ? ` (${i + 1})` : ''}`),
    ),
    lives(
      copyRow(x.e, x.id, fresh, { [a.column]: '987654' }),
      `${x.tag} a write that sends ${a.column} lives`,
    ),
    is(
      `select ${q(a.column)} from public.${q(a.table)} where id = ${lit(fresh)}`,
      source,
      `${x.tag} ${col} is copied from ${s.table}, never the request`,
    ),
    throws(
      `update public.${q(a.table)} set ${q(a.column)} = ${q(a.column)} + 1 where id = ${lit(x.id)}`,
      '23514',
      `${x.tag} ${col} never changes after the row is written`,
    ),
    direct(
      copyRow(x.e, x.id, x.fresh(), { [a.column]: '1', [s.link]: q(s.link) }),
      `select is((${differs}), 0::bigint, ${lit(`${x.tag} a direct write as ${USER_B.slice(-1)} leaves no ${col} that differs from ${s.table}`)});`,
    ),
  ];
}
