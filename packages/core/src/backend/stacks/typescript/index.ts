import { adapterMap } from '../../api/adapter-map';
import { connectProbes } from '../../check/probes-later';
import { phaseLines } from '../../pack/phase-lines';
import type { StackEmitter } from '../types';
import { envExample, NEXT_ROUTE, ruleFiles, serverReadme } from './files';
import { migrationSql } from './migration';
import { tsProbes } from './probes';
import { runtimeContract } from './runtime-contract';
import { drizzleSchema } from './schema-ts';

/**
 * TypeScript API (ADR 003): the shared Postgres core as one migration, Better Auth sign-in, the
 * Go Ship runtime (contract-driven routes with access scopes, validation, transactions, locks,
 * snapshots, idempotency), rule files for the business rules, and a Vitest suite.
 */
export const typescriptEmitter: StackEmitter = {
  id: 'typescript',
  files: (c, revision, assets) => {
    const variant = c.variant ?? 'hono';
    const pad = String(revision).padStart(4, '0');
    const runtime = (assets?.typescript ?? []).filter(
      (f) => variant === 'hono' || f.path !== 'server/index.ts',
    );
    return [
      {
        path: `server/db/migrations/${pad}_backend_contract.sql`,
        content: `${migrationSql(c, revision)}\n`,
      },
      { path: 'server/db/schema.ts', content: drizzleSchema(c) },
      { path: 'server/contract.json', content: `${JSON.stringify(runtimeContract(c), null, 2)}\n` },
      ...ruleFiles(c),
      ...runtime,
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
