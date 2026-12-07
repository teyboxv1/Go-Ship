import type { BackendContractContent } from '@go-ship/schemas';
import { securityPlan, type PlannedCase } from '../security/plan';
import { PROBE_SQL, probeTest } from './pgtap-probe';
import { functionProbe } from './pgtap-security-fns';
import { grantProbe, type Ctx } from './pgtap-security-grants';
import { securityWorld } from './pgtap-world';
import { compileRpcs } from './rpc';
import { lit } from './sql';

/*
 * C2-D: the generated security tests of a Supabase backend (supabase/tests/security.test.sql).
 * One tagged assertion per case of the security plan; a case Supabase cannot run is listed as
 * unsupported with its reason (in the file and in the manifest), never counted as tested.
 * Fixture rows that cannot be built fail their own assertion first.
 */

export const SECURITY_TESTS_PATH = 'supabase/tests/security.test.sql';

export interface RenderedCase {
  id: string;
  status: 'generated' | 'unsupported';
  reason?: string;
}

export interface SecurityTap {
  sql: string;
  assertions: number;
  cases: RenderedCase[];
}

const isFunctionCase = (k: PlannedCase) => k.kind.startsWith('fn-') || k.kind === 'held';

/** One case: its assertion, or why it is unsupported here. */
function render(x: Ctx, k: PlannedCase, n: number): { test: string } | { reason: string } {
  const p = isFunctionCase(k) ? functionProbe(x, k, n) : grantProbe(x, k, n);
  if (typeof p === 'string') return { reason: p };
  const text = `${k.expect === 'allow' ? 'allows' : 'refuses'}: ${k.probe}`;
  if ('condition' in p)
    return { test: `select ok(${p.condition}, ${lit(`[${k.id}] ${k.probe}`)});` };
  return { test: probeTest(k.id, text, p) };
}

export function compileSecurityTap(c: BackendContractContent): SecurityTap {
  const world = securityWorld(c);
  const rpcs = compileRpcs(c).filter((r) => r.kind !== 'totals');
  const fns = new Map(rpcs.map((r) => [r.operation, r.name]));
  const unfinished = new Set(rpcs.filter((r) => !r.complete).map((r) => r.name));
  const x: Ctx = { c, world, fns, unfinished };
  const tests: string[] = [];
  const cases: RenderedCase[] = [];
  const unsupported: string[] = [];
  securityPlan(c).forEach((k, i) => {
    const r = render(x, k, i + 1);
    if ('test' in r) {
      tests.push(r.test);
      cases.push({ id: k.id, status: 'generated' });
    } else {
      cases.push({ id: k.id, status: 'unsupported', reason: r.reason });
      unsupported.push(`-- unsupported [${k.id}]: ${r.reason}`);
    }
  });
  const sql = [
    '-- Security tests (compiled by Go Ship, C2-D): every confirmed grant and database function,',
    '-- probed as real anon/authenticated Postgres identities. Run: supabase test db',
    '-- A passing run covers these cases on these fixture rows only; it is not a proof that the app is secure.',
    'begin;',
    'create extension if not exists pgtap;',
    `select plan(${tests.length || 1});`,
    '',
    PROBE_SQL,
    '',
    '-- Fixture: holder and peer in shop 1, outsider in shop 2, a user with no role.',
    ...world.setup,
    '',
    ...unsupported,
    '',
    ...(tests.length ? tests : [`select ok(true, 'no security case applies to this contract');`]),
    '',
    'select * from finish();',
    'rollback;',
  ].join('\n');
  return { sql: `${sql}\n`, assertions: tests.length || 1, cases };
}
