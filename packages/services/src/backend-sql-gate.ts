import {
  compileBackendFiles,
  contractBlocked,
  emitterFor,
  PGTAP_SHIM,
  POSTGRES_TEST_SHIM,
  serverGateJob,
  withoutHeld,
} from '@go-ship/core';
import type { BackendContract } from '@go-ship/schemas';
import type { ServiceContext, SqlGateResult } from './context';

/*
 * C0 task 7 (decision §10.1a): the generated Supabase migration and its pgTAP suite run on a
 * throwaway Postgres before the plan is shown — only where the host provides the gate (the local
 * MCP server). C3-F: a TypeScript or Laravel contract sends its own migration files and its
 * database-rule cases the same way. Elsewhere the result says `not_validated`; it is never a
 * pass. It executes Go Ship's generated SQL on PGlite: it is not a check of the user's database,
 * and Postgres 16 CI stays the real check.
 */

export async function validateSql(ctx: ServiceContext, c: BackendContract): Promise<SqlGateResult> {
  if (c.target !== 'supabase' && c.target !== 'typescript' && c.target !== 'laravel')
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
  const key = `${c.projectId}:${c.revision}:${c.basis}:${c.target}`;
  if (c.target !== 'supabase') {
    // C3-F: the stack's own migration files and its database-rule cases, rendered as pgTAP.
    const shipped = withoutHeld(c);
    const files = emitterFor(c.target)!.files(shipped, c.revision);
    return ctx.sqlGate({ key, ...serverGateJob(shipped, c.target, files, c.revision) });
  }
  const [migration, tests] = compileBackendFiles(withoutHeld(c), c.revision);
  if (!migration || !tests)
    return { status: 'not_validated', reason: 'No SQL files.', failures: [] };
  return ctx.sqlGate({
    key,
    setup: `${POSTGRES_TEST_SHIM}
${PGTAP_SHIM}`,
    migration: migration.content,
    tests: tests.content,
  });
}
