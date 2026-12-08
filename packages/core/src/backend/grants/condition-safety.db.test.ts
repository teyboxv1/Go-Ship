import { describe, expect, it } from 'vitest';
import { freshDb } from '../compile/test-db';
import { compileSample } from '../test-compile';
import { perfume } from '../test-fixtures';
import { conditionProblems, grantConditionCheck } from './condition-check';
import { conditionSql, sqlLiteral } from './condition-sql';
import { grantReport } from './report';
import { grant } from './test-grants';

/*
 * grant-condition (C2-B, correction 3): typed slices only, checked against the field; values
 * can never become SQL. The literal encoding is proven on PostgreSQL (PGlite locally): hostile
 * strings compare as plain text and execute nothing. In CI it also runs on Postgres 16.
 */

const c = compileSample(perfume);
const field = (f: string) => ({ entity: 'Perfume', field: f });

describe('grant-condition', () => {
  it('accepts typed slices on the grant table and refuses everything else', () => {
    expect(
      conditionProblems(c, 'Perfume', { kind: 'equals', field: field('published'), value: true }),
    ).toEqual([]);
    const bad: Array<[Parameters<typeof conditionProblems>[2], RegExp]> = [
      [{ kind: 'equals', field: field('published'), value: 'yes' }, /true or false/],
      [{ kind: 'equals', field: field('stock'), value: 1.5 }, /whole number/],
      [{ kind: 'equals', field: field('name'), value: 'a\u0000b' }, /control characters/],
      [{ kind: 'equals', field: field('name'), value: 'x'.repeat(201) }, /1 to 200/],
      [{ kind: 'equals', field: field('id'), value: 'x' }, /uuid/],
      [
        { kind: 'equals', field: { entity: 'Order', field: 'total' }, value: 1 },
        /not a field of Perfume/,
      ],
      [{ kind: 'state', field: field('name'), in: ['x'] }, /no state machine/],
      [{ kind: 'unsupported', text: 'price > 0' }, /not a condition Go Ship can check/],
    ];
    for (const [cond, why] of bad)
      expect(conditionProblems(c, 'Perfume', cond).join(' ')).toMatch(why);
  });

  it('never counts an unsupported or precondition-bearing grant as enforceable', () => {
    const odd = grant({
      entity: 'Perfume',
      action: 'read',
      where: [{ kind: 'unsupported', text: 'price > 0' }],
    });
    const pre = grant({
      entity: 'Perfume',
      action: 'read',
      preconditions: [{ kind: 'equals', field: field('published'), value: true }],
    });
    expect(grantConditionCheck(c, pre).gaps.join(' ')).toMatch(/compiled from C3/);
    const r = grantReport({ ...c, grants: [...c.grants, odd, pre] });
    for (const g of [odd, pre]) {
      expect(r.grants.find((a) => a.id === g.id)!.enforceable).toBe(false);
      expect(
        r.findings.some(
          (f) => f.check === 'grant-condition' && f.subject === g.id && f.status === 'failed',
        ),
      ).toBe(true);
    }
  });
});

describe('condition values never become SQL', () => {
  const hostile = [
    "x'); drop table t; --",
    "' or '1'='1",
    '$$; drop table t; $$',
    "\\x41'",
    "E'\\''",
    '"; select pg_sleep(1); --',
    'مرحبا 🌍',
  ];

  it('writes strings as hex only', () => {
    for (const v of hostile) {
      const s = sqlLiteral(v);
      expect(s).toMatch(/^convert_from\('\\x[0-9a-f]*'::bytea, 'UTF8'\)$/);
    }
    expect(sqlLiteral(3)).toBe('3');
    expect(sqlLiteral(false)).toBe('false');
    expect(() => sqlLiteral(Number.NaN)).toThrow();
  });

  it('compares hostile values as plain text on PostgreSQL and runs nothing', async () => {
    const db = await freshDb();
    await db.exec(
      'create table t (name text, status text); create table keep (x int); insert into keep values (1);',
    );
    for (const v of hostile) await db.query('insert into t values ($1, $2)', [v, 'live']);
    const columnOf = (f: { field: string }) => f.field;
    for (const v of hostile) {
      const where = conditionSql(
        { kind: 'equals', field: { entity: 't', field: 'name' }, value: v },
        't',
        columnOf,
      );
      const rows = await db.query<{ name: string }>(`select name from t where ${where}`);
      expect(rows.rows.map((r) => r.name)).toEqual([v]);
    }
    const inSql = conditionSql(
      { kind: 'in', field: { entity: 't', field: 'status' }, values: ['live', "x' or true --"] },
      't',
      columnOf,
    );
    expect((await db.query(`select 1 from t where ${inSql}`)).rows).toHaveLength(hostile.length);
    expect(conditionSql({ kind: 'unsupported', text: '1=1' }, 't', columnOf)).toBe('false');
    expect((await db.query<{ n: number }>('select count(*)::int as n from keep')).rows[0]!.n).toBe(
      1,
    );
    await db.close();
  }, 60_000);
});
