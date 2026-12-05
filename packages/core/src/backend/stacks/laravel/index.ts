import { adapterMap } from '../../api/adapter-map';
import { connectProbes } from '../../check/probes-later';
import { phaseLines } from '../../pack/phase-lines';
import type { StackEmitter } from '../types';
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
  files: (c, revision, assets, m) => [
    ...laravelMigrationFiles(c, revision, m),
    {
      // The runtime refuses to serve unless the database ledger is at this revision.
      path: 'app/GoShip/contract.json',
      content: `${JSON.stringify({ revision, ...laravelContract(c) }, null, 2)}\n`,
    },
    ...laravelAppFiles(c),
    ...laravelRuleFiles(c),
    ...(assets?.laravel ?? []),
    { path: 'app/GoShip/README.md', content: laravelReadme(c) },
  ],
  adapters: (c) => adapterMap(c),
  phaseLines: (c, phase, testCount) => phaseLines(c, phase, testCount),
  probes: (i) => [...laravelProbes(i), ...connectProbes(i)],
  testCount: (c) => Math.max(1, laravelContract(c).operations.length),
  testCommand: './vendor/bin/pest --log-junit pest-results.xml',
};
