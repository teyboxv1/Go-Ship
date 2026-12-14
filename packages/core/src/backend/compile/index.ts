import type { BackendContractContent } from '@go-ship/schemas';
import { migrationFiles } from '../migrate/chain';
import type { Rev, StackSql } from '../migrate/types';
import { SUPABASE_IDENTITY } from './identity';
import { compilePgTap } from './pgtap';
import { accessSql } from './rls';
import { IDEMPOTENCY_SQL, compileRpcs } from './rpc';
import { schemaSql } from './sql';

export interface BackendFile {
  path: string;
  content: string;
}

/** The whole SQL of one Supabase revision: schema, access, functions (every statement re-runnable). */
export function supabaseSql(c: BackendContractContent): string {
  return [
    schemaSql(c),
    accessSql(c),
    ...(c.operations.some((o) => o.transport === 'rpc' && o.idempotent) ? [IDEMPOTENCY_SQL] : []),
    ...compileRpcs(c).map((r) => r.sql),
  ].join('\n\n');
}

export const SUPABASE_SQL: StackSql = {
  stack: 'supabase',
  identity: SUPABASE_IDENTITY,
  full: supabaseSql,
  structure: (c) => schemaSql(c),
};

/**
 * The files Go Ship ships for a Supabase backend (C1 checkpoint C): the baseline of this revision
 * first, then the pgTAP tests, then the ordered deltas from every earlier recorded revision with
 * their preflight, rollback, recovery and adoption files. Other targets get no SQL here.
 */
export function compileBackendFiles(
  c: BackendContractContent,
  revision = 1,
  history: Rev[] = [],
  held: string[] = [],
): BackendFile[] {
  if (c.target !== 'supabase') return [];
  const { files, migrations } = migrationFiles(
    SUPABASE_SQL,
    { revision, contract: c, held },
    history,
  );
  const baseline = migrations.find((m) => m.slot === 1)!.path;
  return [
    files.find((f) => f.path === baseline)!,
    {
      path: 'supabase/tests/backend_contract.test.sql',
      content: `${compilePgTap(c, revision).sql}\n`,
    },
    ...files.filter((f) => f.path !== baseline),
  ];
}

export { compileRpcs, type CompiledRpc } from './rpc';
export { compilePgTap, USER_A, USER_B } from './pgtap';
export { compileSecurityTap, SECURITY_TESTS_PATH, type RenderedCase, type SecurityTap } from './pgtap-security';
export { planIndexes, type PlannedIndex } from './indexes';
export { POSTGRES_TEST_SHIM, PGTAP_SHIM } from './test-shims';
