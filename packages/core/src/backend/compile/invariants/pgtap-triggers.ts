import { apart, copyRow } from '../pgtap-fixtures';
import { lit, q } from '../sql';
import type { InvArtifact } from './plan';
import { caseLives, casePgTap, caseThrows, type RuleCase } from './cases';
import { changed, direct, tbl, type Ctx } from './tap';

/*
 * `[INV-n]` cases of the trigger kinds (C3-B). The table owner's write stands for every path that
 * bypasses row-level security (a Go Ship function, the service role): the trigger must refuse it.
 * The direct path is a signed-in owner writing the table: afterwards the row is unchanged.
 */

type A<K extends InvArtifact['kind']> = Extract<InvArtifact, { kind: K }>;

/** The row as text, compared before and after a direct write. */
const rowText = (a: InvArtifact, id: string) =>
  `(select r::text from ${tbl(a)} r where id = ${lit(id)})`;
const unchanged = (a: InvArtifact, id: string, sql: string, name: string) => {
  const snap = `goship_snap_${id.split('-').slice(3).join('_')}`;
  return [
    `create temp table ${snap} on commit drop as select ${rowText(a, id)} as v;`,
    direct(sql, `select is(${rowText(a, id)}, (select v from ${snap}), ${lit(name)});`),
  ].join('\n');
};

export function immutableTests(a: A<'immutable'>, x: Ctx): RuleCase[] {
  const out: RuleCase[] = [];
  for (const r of a.rules) {
    const tag = `[${r.id}]`;
    const frozen = r.after ? { [r.after.column]: lit(r.after.in[0]!) } : {};
    const row = x.fresh();
    const make = copyRow(x.e, x.id, row, { ...apart(x.e), ...frozen });
    const fields = r.columns.length
      ? x.e.fields.filter((f) => r.columns.includes(f.column))
      : x.e.fields.filter((f) => f.column !== 'id' && !f.derived).slice(0, 1);
    const f = fields[0];
    const upd = f
      ? `update ${tbl(a)} set ${q(f.column)} = ${changed(f)} where id = ${lit(row)}`
      : `update ${tbl(a)} set id = id where id = ${lit(row)}`;
    out.push(caseLives(make, `${tag} a new ${a.table} row can be added`));
    out.push(
      caseThrows(
        upd,
        '23001',
        `${tag} ${a.table}${r.columns.length ? `.${r.columns.join(', ')}` : ''} cannot be changed${r.after ? ` once ${r.after.column} is ${r.after.in.join(' or ')}` : ''}`,
      ),
    );
    if (!r.columns.length)
      out.push(
        caseThrows(
          `delete from ${tbl(a)} where id = ${lit(row)}`,
          '23001',
          `${tag} a ${a.table} row cannot be deleted`,
        ),
      );
    out.push(
      casePgTap(
        unchanged(
          a,
          row,
          `${upd}; delete from ${tbl(a)} where id = ${lit(row)}`,
          `${tag} a direct update or delete leaves the ${a.table} row as it was`,
        ),
      ),
    );
    const status = x.e.fields.find((z) => z.column === r.after?.column);
    const open = status?.enumValues?.find((s) => !r.after?.in.includes(s));
    if (r.after && open && f) {
      const loose = x.fresh();
      const change = `${copyRow(x.e, x.id, loose, { ...apart(x.e), [r.after.column]: lit(open) })}; update ${tbl(a)} set ${q(f.column)} = ${changed(f)} where id = ${lit(loose)}`;
      out.push(caseLives(change, `${tag} a ${open} ${a.table} row can still change`));
    }
  }
  return out;
}

export function transitionTests(a: A<'transition'>, x: Ctx): RuleCase[] {
  const out: RuleCase[] = [];
  const states = x.e.fields.find((f) => f.column === a.column)?.enumValues ?? [];
  const legal = (from: string, to: string) => a.legal.some((m) => m.from === from && m.to === to);
  const at = (row: string, state: string) =>
    copyRow(x.e, x.id, row, { ...apart(x.e), [a.column]: lit(state) });
  const move = (row: string, to: string) =>
    `update ${tbl(a)} set ${q(a.column)} = ${lit(to)} where id = ${lit(row)}`;
  for (const r of a.rules)
    for (const m of r.moves) {
      const tag = `[${r.id}]`;
      const ok = x.fresh();
      out.push(
        caseLives(
          `${at(ok, m.from)}; ${move(ok, m.to)}`,
          `${tag} ${a.table}.${a.column} moves ${m.from} → ${m.to} (${m.operation})`,
        ),
      );
      const bad = states.find((s) => s !== m.from && !legal(m.from, s));
      const row = x.fresh();
      if (bad)
        out.push(
          caseThrows(
            `${at(row, m.from)}; ${move(row, bad)}`,
            '23514',
            `${tag} ${a.table}.${a.column} cannot move ${m.from} → ${bad}`,
          ),
        );
      if (!a.direct) {
        const own = x.fresh();
        out.push(
          casePgTap(
            `${at(own, m.from)};\n${unchanged(a, own, move(own, m.to), `${tag} a direct write cannot move ${a.table}.${a.column} ${m.from} → ${m.to} around ${m.operation}`)}`,
          ),
        );
      }
    }
  return out;
}
