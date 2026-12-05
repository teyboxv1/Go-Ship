import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileRpcs } from '../compile';
import { freshDb, testEngine, type Db } from '../compile/test-db';
import { emitterFor } from '../stacks';
import { REVS } from './test-revisions';
import type { Rev } from './types';

/*
 * T-MIG-HELD (C1 checkpoint C): an operation moves between transports and holds across revisions
 * of one deployed database. After every delta the database has exactly the functions and execute
 * grants of the revision; a held operation has none. Own-server stacks: the runtime contract of
 * each revision leaves the held operation out and its held-routes list names it.
 */

type C = BackendContractContent;
const r1 = REVS.r1;
const fn = compileRpcs(r1)[0]!;
const op = fn.operation;

const hold = (c: C): C => ({
  ...c,
  validation: [
    ...c.validation,
    { pass: 9, code: 'effect-unsupported', status: 'failed', message: `Held: ${op}`, subject: op },
  ],
});
const withOp = (c: C, f: (o: C['operations'][number]) => C['operations'][number] | null): C => ({
  ...c,
  operations: c.operations.flatMap((o) => (o.id === op ? [f(o)].filter((x) => !!x) : [o])),
});

const steps: Array<[string, C]> = [
  ['r1: function', r1],
  ['r2: RPC → held', hold(r1)],
  ['r3: held → permitted RPC', r1],
  ['r4: RPC → direct table write', withOp(r1, (o) => ({ ...o, transport: 'table' }))],
  ['r5: table → RPC', r1],
  ['r6: table → held', hold(withOp(r1, (o) => ({ ...o, transport: 'table' })))],
  ['r7: operation removed', withOp(r1, () => null)],
];

const supabase = emitterFor('supabase')!;
const filesOf = (n: number) => {
  const history: Rev[] = steps
    .slice(0, n - 1)
    .map(([, c], i) => ({ revision: i + 1, contract: c, held: [] }));
  return supabase
    .files(steps[n - 1]![1], n, undefined, { history, held: [] })
    .filter((f) => f.path.startsWith('supabase/migrations/'))
    .sort((a, b) => a.path.localeCompare(b.path));
};

const state = async (db: Db) => {
  const r = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = '${fn.name}'`,
  );
  if (!r.rows[0]!.n) return 'no function';
  const g = await db.query<{ a: boolean; b: boolean }>(
    `select has_function_privilege('authenticated', 'public.${fn.name}(jsonb, text)', 'execute') as a,
            has_function_privilege('anon', 'public.${fn.name}(jsonb, text)', 'execute') as b`,
  );
  return `function, authenticated ${g.rows[0]!.a}, anon ${g.rows[0]!.b}`;
};

describe(`T-MIG-HELD (${testEngine()})`, () => {
  it('each delta leaves exactly the functions and grants of its revision', async () => {
    const db = await freshDb();
    const seen: string[] = [];
    for (let n = 1; n <= steps.length; n++) {
      for (const f of filesOf(n)) await db.exec(f.content);
      seen.push(`${steps[n - 1]![0]}: ${await state(db)}`);
    }
    expect(seen).toEqual([
      'r1: function: function, authenticated true, anon false',
      'r2: RPC → held: no function',
      'r3: held → permitted RPC: function, authenticated true, anon false',
      'r4: RPC → direct table write: no function',
      'r5: table → RPC: function, authenticated true, anon false',
      'r6: table → held: no function',
      'r7: operation removed: no function',
    ]);
    const ledger = await db.query<{ n: number }>(
      'select max(revision) as n from public.goship_revisions',
    );
    expect(Number(ledger.rows[0]!.n)).toBe(7);
    await db.close();
  }, 120_000);

  it('the delta into a held revision names the hold and drops the function by name', () => {
    const delta = filesOf(2).find((f) => f.path.endsWith('_goship_r2.sql'))!.content;
    const line = delta.split('\n').find((l) => l.includes('Held operations'));
    expect(line).toContain(op);
    expect(delta).toContain(
      `function ${fn.name}(payload jsonb, idempotency_key text) dropped if present`,
    );
  });

  it("own-server stacks: the held revision's runtime contract leaves it out, the held routes name it", () => {
    for (const stack of ['typescript', 'laravel'] as const) {
      const e = emitterFor(stack)!;
      const own = (x: C): C => ({
        ...x,
        target: stack,
        operations: x.operations.map((o) => ({ ...o, transport: 'http' as const })),
      });
      const c = own(hold(r1));
      const files = e.files(c, 2, undefined, {
        history: [{ revision: 1, contract: own(r1), held: [] }],
        held: [],
      });
      const contract = files.find((f) => f.path.endsWith('contract.json'))!.content;
      expect(JSON.parse(contract).revision).toBe(2);
      const ops = (JSON.parse(contract) as { operations: Array<{ id: string }> }).operations;
      expect(ops.map((o) => o.id)).not.toContain(op);
      expect(files.find((f) => /held/i.test(f.path))?.content).toContain(op);
      expect(files.some((f) => f.path.endsWith('_goship_r2.sql'))).toBe(true);
    }
  });
});
