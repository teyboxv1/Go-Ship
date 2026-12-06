import {
  compileBackendFiles,
  contractBlocked,
  PGTAP_SHIM,
  POSTGRES_TEST_SHIM,
  withoutHeld,
} from '@go-ship/core';
import type { BackendContract } from '@go-ship/schemas';
import type { ServiceContext, SqlGateResult } from './context';

/*
 * C0 task 7 (decision §10.1a): the generated Supabase migration and its pgTAP suite run on a
 * throwaway Postgres before the plan is shown — only where the host provides the gate (the local
 * MCP server). Elsewhere, or for other stacks, the result says `not_validated`; it is never a
 * pass. Postgres 16 CI stays the real check.
 */

export async function validateSql(ctx: ServiceContext, c: BackendContract): Promise<SqlGateResult> {
  if (c.target !== 'supabase')
    return {
      status: 'not_validated',
      reason: `No SQL gate for the ${c.target} stack.`,
      failures: [],
    };
  if (contractBlocked(c).length)
    return {
      status: 'not_validated',
      reason: 'The contract is blocked: no SQL is generated.',
      failures: [],
    };
  if (!ctx.sqlGate)
    return {
      status: 'not_validated',
      reason: 'The SQL gate runs only in the local Go Ship MCP server; this plan was not executed.',
      failures: [],
    };
  const [migration, tests] = compileBackendFiles(withoutHeld(c), c.revision);
  if (!migration || !tests)
    return { status: 'not_validated', reason: 'No SQL files.', failures: [] };
  return ctx.sqlGate({
    key: `${c.projectId}:${c.revision}:${c.basis}`,
    setup: `${POSTGRES_TEST_SHIM}
${PGTAP_SHIM}`,
    migration: migration.content,
    tests: tests.content,
  });
}
