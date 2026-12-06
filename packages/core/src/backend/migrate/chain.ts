import type { BackendFile } from '../compile';
import { adoptSql, baselineSql, deltaSql } from './delta';
import { recoveryMd } from './recovery';
import { schemaDiff } from './schema-diff';
import { installedSql, preflightSql, rollbackSql } from './side-files';
import type { ChainContext, Rev, StackSql } from './types';
import {
  adoptPath,
  INSTALLED_PATH,
  migrationPath,
  preflightPath,
  recoveryPath,
  rollbackPath,
} from './versions';

/*
 * The ordered path of one stack (D1): from the oldest recorded revision that can still migrate
 * forward to the current one, every pair joined by a supported delta. A pair Go Ship cannot
 * migrate ends the chain there; if it is the current pair, the pack is blocked.
 */

export interface MigrationChain {
  chain: Rev[];
  /** Unsupported changes from the latest earlier revision to the current one (blocks the pack). */
  blocked: string[];
}

export function migrationChain(sql: StackSql, current: Rev, history: Rev[]): MigrationChain {
  const earlier = history
    .filter((h) => h.revision < current.revision && h.contract.target === current.contract.target)
    .sort((a, b) => a.revision - b.revision);
  const chain = [current];
  for (let i = earlier.length - 1; i >= 0; i--) {
    const prev = earlier[i]!;
    const d = schemaDiff(prev.contract, chain[0]!.contract, sql.identity);
    if (d.blocked.length)
      return {
        chain,
        blocked:
          chain.length === 1
            ? d.blocked.map((b) => `r${prev.revision} → r${current.revision}: ${b}`)
            : [],
      };
    chain.unshift(prev);
  }
  return { chain, blocked: [] };
}

export interface MigrationFile {
  revision: number;
  slot: 0 | 1;
  path: string;
  /** The rollback file of a delta (Laravel's `down()` runs it). */
  rollback?: string;
}

export function migrationFiles(
  sql: StackSql,
  current: Rev,
  history: Rev[],
): { files: BackendFile[]; migrations: MigrationFile[] } {
  const { chain } = migrationChain(sql, current, history);
  const all = [...history.filter((h) => h.revision < current.revision), current];
  const ctx: ChainContext = {
    sql,
    tables: [...new Set(all.flatMap((r) => r.contract.entities.map((e) => e.table)))].sort(),
    owners: all.map((r) => ({ ...r.contract, revision: r.revision })),
  };
  const files: BackendFile[] = [];
  const migrations: MigrationFile[] = [];
  chain.forEach((to, i) => {
    const from = chain[i - 1];
    if (!from) return;
    const path = migrationPath(sql.stack, to.revision, 0);
    migrations.push({ revision: to.revision, slot: 0, path, rollback: rollbackPath(to.revision) });
    files.push(
      { path, content: deltaSql(ctx, from, to) },
      { path: preflightPath(to.revision), content: preflightSql(ctx, from, to) },
      { path: rollbackPath(to.revision), content: rollbackSql(ctx, from, to) },
      { path: recoveryPath(to.revision), content: recoveryMd(ctx, from, to) },
    );
  });
  const baseline = migrationPath(sql.stack, current.revision, 1);
  migrations.push({ revision: current.revision, slot: 1, path: baseline });
  files.push({ path: baseline, content: baselineSql(ctx, current) });
  for (const r of chain) files.push({ path: adoptPath(r.revision), content: adoptSql(ctx, r) });
  files.push({ path: INSTALLED_PATH, content: installedSql(ctx, chain) });
  return { files, migrations };
}
