import { adapterMap } from '../../api/adapter-map';
import { connectProbes } from '../../check/probes-later';
import { phaseLines } from '../../pack/phase-lines';
import type { StackEmitter } from '../types';
import { databaseUserFile } from '../database-user';
import { dbRuleSuiteFiles } from '../db-rule-suite';
import { envExample, NEXT_ROUTE, ruleFiles, serverReadme } from './files';
import { migrationFiles } from '../../migrate/chain';
import { TYPESCRIPT_SQL } from './migration';
import { tsProbes } from './probes';
import { runtimeContract } from './runtime-contract';
import { drizzleSchema } from './schema-ts';

/**
 * TypeScript API (ADR 003): the shared Postgres core as versioned migrations, Better Auth sign-in, the
 * Go Ship runtime (contract-driven routes with access scopes, validation, transactions, locks,
 * snapshots, idempotency), rule files for the business rules, and a Vitest suite.
 */
export const typescriptEmitter: StackEmitter = {
  id: 'typescript',
  files: (c, revision, assets, m) => {
    const variant = c.variant ?? 'hono';
    const migrations = migrationFiles(
      TYPESCRIPT_SQL,
      { revision, contract: c, held: m?.held ?? [] },
      m?.history ?? [],
    ).files;
    // C3-F: the database-rule suite and its runner ship only when the stack compiles a rule.
    const suite = dbRuleSuiteFiles(c, migrations);
    const runtime = (assets?.typescript ?? []).filter(
      (f) =>
        (variant === 'hono' || f.path !== 'server/index.ts') &&
        (suite.length > 0 || f.path !== 'tests/db-rules.test.ts'),
    );
    return [
      ...migrations,
      { path: 'server/db/schema.ts', content: drizzleSchema(c) },
      {
        // The runtime refuses to serve unless the database ledger is at this revision.
        path: 'server/contract.json',
        content: `${JSON.stringify({ revision, ...runtimeContract(c) }, null, 2)}\n`,
      },
      ...ruleFiles(c),
      ...runtime,
      ...suite,
      databaseUserFile(),
      { path: '.env.example', content: envExample(c) },
      { path: 'server/README.md', content: serverReadme(variant) },
      ...(variant === 'next'
        ? [{ path: 'src/app/api/[[...route]]/route.ts', content: NEXT_ROUTE }]
        : []),
    ];
  },
  adapters: (c) => adapterMap(c),
  phaseLines: (c, phase, testCount) => phaseLines(c, phase, testCount),
  probes: (i) => [...tsProbes(i), ...connectProbes(i)],
  testCount: (c) => Math.max(1, runtimeContract(c).operations.length),
  testCommand: 'npx vitest run tests',
};
