import type { BackendContractContent, CheckTest, ContractEntity } from '@go-ship/schemas';
import { copyRow, rowId } from '../pgtap-fixtures';
import { lit, q } from '../sql';
import { brokenSql } from './broken';
import { capacityTests, derivedTests, serverFunction } from './pgtap-server';
import { immutableTests, transitionTests } from './pgtap-triggers';
import { invariantPlan, type InvArtifact } from './plan';
import {
  caseDirect,
  caseLives,
  caseOk,
  casePgTap,
  caseThrows,
  renderCase,
  type RuleCase,
} from './cases';
import { tbl, type Ctx } from './tap';

/*
 * `[INV-n]` pgTAP tests of typed database rules (C3-B, plan §4). Each artifact gets: its marker;
 * a negative case (the rule refuses a breaking write by the table owner — the path a Go Ship
 * function or the service role takes); a positive control (an allowed write lives); and a
 * direct-path case (a signed-in owner writing the table directly leaves no broken row, §10.6).
 * Rows are fresh copies of the fixture row, so the cases do not depend on each other.
 */

type A<K extends InvArtifact['kind']> = Extract<InvArtifact, { kind: K }>;

const none = (a: InvArtifact, name: string) =>
  `select is((select count(*) from (${brokenSql(a)}) v), 0::bigint, ${lit(name)});`;

/** The lookup of an artifact's comment (its `goship:INV-n` marker). */
function commentOf(a: InvArtifact): string {
  if (a.kind === 'capacity' || a.kind === 'derived')
    return `obj_description(to_regprocedure(${lit(`public.${q(serverFunction(a))}()`)}), 'pg_proc')`;
  if (a.kind === 'unique' && !a.reused)
    return `obj_description(to_regclass(${lit(`public.${q(a.name)}`)}), 'pg_class')`;
  if (a.kind === 'immutable' || a.kind === 'transition')
    return `(select obj_description(oid, 'pg_trigger') from pg_trigger where tgname = ${lit(a.name)} and tgrelid = '${tbl(a)}'::regclass)`;
  return `(select obj_description(oid, 'pg_constraint') from pg_constraint where conname = ${lit(a.name)} and conrelid = '${tbl(a)}'::regclass)`;
}

const markers = (a: InvArtifact): RuleCase[] =>
  a.ids.map((i) =>
    caseOk(
      `coalesce(${commentOf(a)}, '') ~ ${lit(`goship:${i}( |$)`)}`,
      `[${i}] ${a.name} carries goship:${i}`,
    ),
  );

function uniqueTests(a: A<'unique'>, x: Ctx): RuleCase[] {
  const cols = a.columns.join(', ');
  const set = a.where ? { [a.where.column]: lit(a.where.in[0]!) } : {};
  const dup = a.where
    ? `${copyRow(x.e, x.id, x.fresh(), set)}; ${copyRow(x.e, x.id, x.fresh(), set)}`
    : copyRow(x.e, x.id, x.fresh(), {});
  const when = a.where ? ` while ${a.where.column} is ${a.where.in.join(' or ')}` : '';
  const out = [caseThrows(dup, '23505', `${x.tag} (${cols}) cannot be taken twice${when}`)];
  const status = x.e.fields.find((f) => f.column === a.where?.column);
  const off = status?.enumValues?.find((s) => !a.where?.in.includes(s));
  if (a.where && off) {
    const o = { [a.where.column]: lit(off) };
    const two = `${copyRow(x.e, x.id, x.fresh(), o)}; ${copyRow(x.e, x.id, x.fresh(), o)}`;
    out.push(caseLives(two, `${x.tag} rows that are ${off} do not count`));
  }
  out.push(caseDirect(dup, none(a, `${x.tag} a direct insert leaves no repeated (${cols})`)));
  return out;
}

function checkValues(test: CheckTest, other: string | null) {
  if (test.op === 'range')
    return test.min !== null
      ? { bad: String(test.min - 1), edge: String(test.min) }
      : { bad: String((test.max ?? 0) + 1), edge: String(test.max ?? 0) };
  if (test.op === 'length')
    return { bad: `repeat('x', ${test.max + 1})`, edge: `repeat('x', ${test.max})` };
  if (test.op === 'in') return { bad: `'goship_not_allowed'`, edge: lit(test.values[0]!) };
  return { bad: ['<', '>', '<>'].includes(test.comparator) ? q(other!) : null, edge: null };
}

function checkTests(a: A<'check'>, x: Ctx): RuleCase[] {
  const { bad, edge } = checkValues(a.test, a.other);
  if (!bad) return [];
  const set = (v: string) => `update ${tbl(a)} set ${q(a.column)} = ${v} where id = ${lit(x.id)}`;
  const col = `${a.table}.${a.column}`;
  return [
    caseThrows(set(bad), '23514', `${x.tag} ${col} refuses a value outside the rule`),
    ...(edge ? [caseLives(set(edge), `${x.tag} ${col} accepts the boundary value`)] : []),
    caseDirect(set(bad), none(a, `${x.tag} a direct update leaves no ${col} outside the rule`)),
  ];
}

function exclusionTests(a: A<'exclusion'>, x: Ctx): RuleCase[] {
  const on = a.active ? { [a.active.column]: lit(a.active.in[0]!) } : {};
  const len = `(${q(a.end)} - ${q(a.start)})`;
  /** A copy `days` later, `minutes` after that, or starting where that copy ends. */
  const row = (days: number, minutes: number, after = false) => {
    // V1 (C5): date columns move by whole days (`date + interval` is a timestamp, and a
    // timestamp plus the day count `len` does not exist); an overlap is one day later.
    // (one-day fixture ranges: the overlapping copy starts the same day)
    const shift = a.dates ? `${days}` : `interval '${days} days ${minutes} minutes'`;
    // Back to back: inclusive dates start the day after the other ends.
    const next = after ? ` + ${len}${a.inclusive ? ' + 1' : ''}` : '';
    const start = `${q(a.start)} + ${shift}${next}`;
    return copyRow(x.e, x.id, x.fresh(), { ...on, [a.start]: start, [a.end]: `${start} + ${len}` });
  };
  const overlap = (d: number) => `${row(d, 0)}; ${row(d, 30)}`;
  const res = a.resource;
  return [
    caseThrows(overlap(20), '23P01', `${x.tag} ${a.table}: an overlapping ${res} row is refused`),
    caseLives(
      `${row(10, 0)}; ${row(10, 0, true)}`,
      `${x.tag} ${a.table}: back-to-back ${res} rows are allowed`,
    ),
    caseDirect(overlap(30), none(a, `${x.tag} a direct insert leaves no overlapping ${res} rows`)),
  ];
}

function referenceTests(a: A<'reference'>, x: Ctx): RuleCase[] {
  const set = `update ${tbl(a)} set ${q(a.column)} = gen_random_uuid() where id = ${lit(x.id)}`;
  const col = `${a.table}.${a.column}`;
  return [
    caseThrows(set, '23503', `${x.tag} ${col} cannot point at a missing ${a.to} row`),
    caseDirect(set, none(a, `${x.tag} a direct update leaves no ${col} pointing nowhere`)),
  ];
}

/** The `[INV-n]` cases of every typed database rule artifact, in the suite's order. */
export function invariantCases(
  c: BackendContractContent,
  ordered: ContractEntity[],
  ids: Map<string, string>,
): { artifact: InvArtifact; cases: RuleCase[] }[] {
  const out: { artifact: InvArtifact; cases: RuleCase[] }[] = [];
  const artifacts = invariantPlan(c).artifacts;
  // C3-C1: copies of a counted row need enough left on every parent (derived cases).
  const plenty = (table: string) =>
    artifacts.flatMap((b) =>
      b.kind === 'capacity' && b.table === table && 'column' in b.limit
        ? [`update public.${q(b.parentTable)} set ${q(b.limit.column)} = 1000`]
        : [],
    );
  artifacts.forEach((a, k) => {
    const e = ordered.find((z) => z.name === a.entity);
    if (!e) return;
    let n = 0x20 + k * 16;
    const x: Ctx = {
      e,
      id: ids.get(e.name)!,
      fresh: () => rowId(ordered.indexOf(e), n++),
      tag: a.ids.map((i) => `[${i}]`).join(' '),
    };
    const pg = (t: string[]) => t.map(casePgTap);
    const cases = [...markers(a)];
    if (a.kind === 'unique') cases.push(...uniqueTests(a, x));
    if (a.kind === 'check') cases.push(...checkTests(a, x));
    if (a.kind === 'exclusion') cases.push(...exclusionTests(a, x));
    if (a.kind === 'reference') cases.push(...referenceTests(a, x));
    if (a.kind === 'immutable') cases.push(...immutableTests(a, x));
    if (a.kind === 'transition') cases.push(...transitionTests(a, x));
    if (a.kind === 'capacity') cases.push(...pg(capacityTests(a, x, ids.get(a.parentEntity)!)));
    if (a.kind === 'derived') cases.push(...pg(derivedTests(a, x, plenty(a.table))));
    out.push({ artifact: a, cases });
  });
  return out;
}

export function invariantTests(
  c: BackendContractContent,
  ordered: ContractEntity[],
  ids: Map<string, string>,
): string[] {
  return invariantCases(c, ordered, ids).flatMap((g) => g.cases.map(renderCase));
}
