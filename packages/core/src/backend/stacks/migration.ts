import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { SUPABASE_SQL } from '../compile';
import { migrationChain } from '../migrate/chain';
import type { Rev, StackSql } from '../migrate/types';
import { contractBlocked, heldOperations, withoutHeld } from '../validate';
import { finding } from '../validate/finding';
import { LARAVEL_SQL } from './laravel/migrations';
import { TYPESCRIPT_SQL } from './typescript/migration';

/*
 * The migration side of a pack (C1 checkpoint C): which earlier revisions form this stack's
 * history, and whether the change from the latest one can be migrated at all.
 */

type Previous = Array<BackendContractContent & { revision?: number }>;

export const MIGRATION_UNSUPPORTED = 'migration-unsupported';

const SQL: Record<string, StackSql> = {
  supabase: SUPABASE_SQL,
  typescript: TYPESCRIPT_SQL,
  laravel: LARAVEL_SQL,
};

/**
 * Earlier recorded revisions of the same stack that could have been deployed (not blocked),
 * oldest first. A revision of another stack is another database: never part of the chain.
 */
export function stackHistory(c: BackendContractContent, previous: Previous): Rev[] {
  return previous
    .map((p, i) => ({ p, revision: p.revision ?? i + 1 }))
    .filter(({ p }) => p.target === c.target && !contractBlocked(p).length)
    .map(({ p, revision }) => ({ revision, contract: p, held: [...heldOperations(p)] }))
    .sort((a, b) => a.revision - b.revision);
}

/** One failed finding per change Go Ship cannot migrate from the latest earlier revision. */
export function migrationFindings(
  c: BackendContractContent,
  revision: number,
  history: Rev[],
): ValidationFinding[] {
  const sql = SQL[c.target];
  if (!sql) return [];
  const current: Rev = { revision, contract: withoutHeld(c), held: [] };
  const contained = history.map((h) => ({ ...h, contract: withoutHeld(h.contract) }));
  return migrationChain(sql, current, contained).blocked.map((line) =>
    finding(
      11,
      MIGRATION_UNSUPPORTED,
      'failed',
      `Blocked: ${line}. A database deployed from the earlier revision cannot be migrated safely, so this pack is not generated. Change the product so the existing column or table stays, or start a new database.`,
      `r${revision}`,
    ),
  );
}
