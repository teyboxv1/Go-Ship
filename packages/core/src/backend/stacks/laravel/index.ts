import { adapterMap } from '../../api/adapter-map';
import { connectProbes } from '../../check/probes-later';
import { phaseLines } from '../../pack/phase-lines';
import type { StackEmitter } from '../types';
import { databaseUserFile } from '../database-user';
import { dbRuleSuiteFiles } from '../db-rule-suite';
import { laravelAppFiles } from './files';
import { laravelRuleFiles } from './rule-files';
import { laravelMigrationFiles } from './migrations';
import { laravelReadme } from './setup-files';
import { laravelProbes } from './probes';
import { laravelContract } from './runtime-contract';

/**
 * Laravel (ADR 003): the shared Postgres core applied by versioned migrations (`DB::unprepared`),
 * Sanctum SPA sign-in, Eloquent models with HasUuids and $fillable, policies and owner scopes,
 * FormRequest validation, the Go Ship runtime (transactions, row locks, snapshots, idempotency,
 * rate limits), rule classes for the business rules, and a data-driven Pest suite.
 */
export const laravelEmitter: StackEmitter = {
  id: 'laravel',
  files: (c, revision, assets, m) => {
    const migrations = laravelMigrationFiles(c, revision, m);
    // C3-F: the database-rule suite and its runner ship only when the stack compiles a rule.
    const suite = dbRuleSuiteFiles(c, migrations);
    const runner = 'tests/Feature/DbRulesTest.php';
    return [
      ...migrations,
      {
        // The runtime refuses to serve unless the database ledger is at this revision.
        path: 'app/GoShip/contract.json',
        content: `${JSON.stringify({ revision, ...laravelContract(c) }, null, 2)}\n`,
      },
      ...laravelAppFiles(c),
      ...laravelRuleFiles(c),
      ...(assets?.laravel ?? []).filter((f) => suite.length > 0 || f.path !== runner),
      ...suite,
      databaseUserFile(),
      { path: 'app/GoShip/README.md', content: laravelReadme(c) },
    ];
  },
  adapters: (c) => adapterMap(c),
  phaseLines: (c, phase, testCount) => phaseLines(c, phase, testCount),
  probes: (i) => [...laravelProbes(i), ...connectProbes(i)],
  testCount: (c) => Math.max(1, laravelContract(c).operations.length),
  testCommand: './vendor/bin/pest --log-junit pest-results.xml',
};
