import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { movesOf, multiTarget, TARGET_KEY } from '../moves';
import { snake } from '../../names';
import { direct, lives, throws } from '../invariants/tap';
import { asUser, copyRow, rowId, USER_A, USER_B, value } from '../pgtap-fixtures';
import { inputColumns } from '../rpc-parts';
import { lit, q } from '../sql';
import { preconditionPlan } from './plan';
import type { PreArtifact, PreTest } from './types';

/*
 * `[INV-n]` pgTAP cases of the C3-C2 preconditions (Supabase). Each calls the generated function
 * as signed-in user A (given the operation's roles): false → refused (23514, the rule's text only),
 * nothing written; true → allowed; a null identity fails closed; a direct table write as user B
 * leaves nothing. Rows are fresh copies of the fixture rows (the cases come last).
 */

type C = BackendContractContent;
type Count = Extract<PreTest, { form: 'count' }>;
type Path = Extract<PreTest, { form: 'actor' | 'linked' }>;

const CMP = (cmp: Count['comparator'], a: number, b: number) =>
  ({ '<': a < b, '<=': a <= b, '>': a > b, '>=': a >= b, '=': a === b, '<>': a !== b })[cmp];
const countFor = (t: Count, truth: boolean) => {
  for (let k = 0; k <= t.n + 2; k++) if (CMP(t.comparator, k, t.n) === truth) return k;
  return 0;
};

interface World {
  ordered: ContractEntity[];
  ids: Map<string, string>;
  fresh: () => string;
}

const byTable = (w: World, table: string) => w.ordered.find((e) => e.table === table);

/** Exactly `k` counted rows point at `target` (copies of the fixture row, owner path). */
function setCount(w: World, t: Count, target: string, k: number): string {
  const e = w.ordered.find((x) => x.name === t.childEntity)!;
  const owner = e.fields.find((f) => f.nullable && e.owner.via === 'self' && f.type === 'uuid');
  const where = t.where ? ` and ${q(t.where.column)} in (${t.where.in.map(lit).join(', ')})` : '';
  const rows = Array.from({ length: k }, () =>
    copyRow(e, w.ids.get(e.name)!, w.fresh(), {
      [t.link]: lit(target),
      ...(t.where ? { [t.where.column]: lit(t.where.in[0]!) } : {}),
      ...(owner ? { [owner.column]: 'null' } : {}),
    }),
  );
  return [
    `delete from public.${q(t.child)} where ${q(t.link)} = ${lit(target)}${where}`,
    ...rows,
  ].join('; ');
}

/** Sets the value at the end of the path (one link from the start at most), or null. */
function setPath(a: PreArtifact, t: Path, startId: string, v: string): string | null {
  if (!t.steps.length)
    return `update public.${q(a.table)} set ${q(t.start.column)} = ${v} where id = ${lit(startId)}`;
  if (t.steps.length > 1) return null;
  const s = t.steps[0]!;
  const id = t.start.key
    ? lit(startId)
    : `(select ${q(t.start.column)} from public.${q(a.table)} where id = ${lit(startId)})`;
  return `update public.${q(s.table)} set ${q(s.column)} = ${v} where id = ${id}`;
}

function pathValue(w: World, t: Path, truth: boolean): string | null {
  if (t.form === 'actor') return lit((t.test === 'is') === truth ? USER_A : USER_B);
  const end = t.steps.at(-1) ?? null;
  const e = end ? byTable(w, end.table) : null;
  const all = e?.fields.find((f) => f.column === end?.column)?.enumValues ?? [];
  const pick = (t.test === 'in') === truth ? t.values[0] : all.find((x) => !t.values.includes(x));
  return pick ? lit(pick) : null;
}

function cases(c: C, a: PreArtifact, w: World): string[] {
  const op = c.operations.find((o) => o.id === a.operation)!;
  const e = w.ordered.find((x) => x.name === a.entity)!;
  const fn = `public.${q(snake(op.id))}`;
  const tag = `[${a.id}]`;
  const roles = op.roles.map((r) => `(${lit(USER_A)}, ${lit(r)})`).join(', ');
  const t = a.test;
  const startKey = t.form === 'count' ? null : t.start.key;
  const startCol = t.form === 'count' ? '' : t.start.column;
  // The row the path starts at: a fresh target (moves) or a fresh parent the create links to.
  const parent = t.form !== 'count' && t.start.key ? byTable(w, t.steps[0]!.table) : null;
  const start = w.fresh();
  // C3-D1: the move this rule guards (its target's first source state, unless it names one).
  const from =
    a.move?.from ??
    c.stateMachines
      .flatMap((m) => m.transitions)
      .find((x) => x.operation === op.id && x.to === a.move?.to)?.from;
  const made = parent
    ? copyRow(parent, w.ids.get(parent.name)!, start, {})
    : copyRow(e, w.ids.get(e.name)!, start, a.move && from ? { [a.move.column]: lit(from) } : {});
  const payload = parent
    ? `jsonb_build_object(${inputColumns(e, op)
        .map((i) => `${lit(i.key)}, ${i.key === startKey ? lit(start) : value(e, i.field, w.ids)}`)
        .join(', ')})`
    : multiTarget(movesOf(c, op))
      ? `jsonb_build_object('id', ${lit(start)}, ${lit(TARGET_KEY)}, ${lit(a.move!.to)})`
      : `jsonb_build_object('id', ${lit(start)})`;
  const call = `select ${fn}(${payload})`;
  const arrange = (truth: boolean) => {
    if (t.form === 'count') return setCount(w, t, start, countFor(t, truth));
    const v = pathValue(w, t, truth);
    return v ? setPath(a, t, start, v) : null;
  };
  const [no, yes] = [arrange(false), arrange(true)];
  if (!no || !yes) return [];
  const refused = `${a.id}: ${a.statement.replace(/\s+/g, ' ')}`;
  const written = parent
    ? `select count(*) from public.${q(a.table)} where ${q(startCol)} = ${lit(start)}`
    : `select ${q(a.move!.column)}::text from public.${q(a.table)} where id = ${lit(start)}`;
  const unchanged = parent ? '0::bigint' : lit(from ?? '');
  const out = [
    `select ok(pg_get_functiondef('${fn}(jsonb, text)'::regprocedure) ~ ${lit(`goship:${a.id}:`)}, ${lit(`${tag} ${snake(op.id)} carries goship:${a.id}`)});`,
    lives(
      `${made}; insert into public.user_roles (user_id, role) values ${roles} on conflict do nothing; ${no}`,
      `${tag} setup: the rule is false`,
    ),
    asUser(
      USER_A,
      `select throws_ok(${lit(call)}, '23514', ${lit(`goship:${refused}`)}, ${lit(`${tag} false: refused with the rule's text only`)});`,
    ),
    `select is((${written}), ${unchanged}, ${lit(`${tag} a refused call writes nothing`)});`,
  ];
  const end =
    t.form === 'actor' ? (t.steps[0] ?? { table: a.table, column: t.start.column }) : null;
  const nullable =
    end && byTable(w, end.table)?.fields.find((f) => f.column === end.column)?.nullable;
  if (t.form === 'actor' && t.steps.length <= 1 && nullable) {
    const nul = setPath(a, t, start, 'null');
    if (nul)
      out.push(
        lives(nul, `${tag} setup: the stored user is unknown (null)`),
        asUser(USER_A, throws(call, '23514', `${tag} a null identity fails closed`)),
      );
  }
  out.push(
    lives(yes, `${tag} setup: the rule is true`),
    asUser(USER_A, lives(call, `${tag} true: allowed`)),
  );
  if (parent)
    out.push(
      direct(
        `insert into public.${q(a.table)} (${q(startCol)}) values (${lit(start)})`,
        `select is((${written}), 1::bigint, ${lit(`${tag} a direct insert as B adds nothing (only the function's row)`)});`,
      ),
    );
  else {
    const other = w.fresh();
    const col = q(a.move!.column);
    out.push(
      lives(
        copyRow(e, w.ids.get(e.name)!, other, from ? { [a.move!.column]: lit(from) } : {}),
        `${tag} setup: another row to move`,
      ),
      direct(
        `update public.${q(a.table)} set ${col} = ${lit(a.move!.to)} where id = ${lit(other)}`,
        `select is((select ${col}::text from public.${q(a.table)} where id = ${lit(other)}), ${lit(from ?? '')}, ${lit(`${tag} a direct move as B is refused`)});`,
      ),
    );
  }
  return out;
}

/** The `[INV-n]` cases of every compiled precondition (none: []). */
export function preconditionTests(
  c: C,
  ordered: ContractEntity[],
  ids: Map<string, string>,
): string[] {
  let n = 0x60;
  const w: World = { ordered, ids, fresh: () => rowId(ordered.length, n++) };
  return preconditionPlan(c).compiled.flatMap((a) => cases(c, a, w));
}
