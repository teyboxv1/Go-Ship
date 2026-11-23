import { adapterMap } from '../api/adapter-map';
import { connectProbes, flowProbes, hardeningProbes } from '../check/probes-later';
import { dataProbes } from '../check/probes';
import { operationProbes } from '../check/probes-ops';
import { compileBackendFiles } from '../compile';
import { compilePgTap } from '../compile/pgtap';
import { phaseLines } from '../pack/phase-lines';
import type { StackEmitter } from './types';

/**
 * Supabase: one SQL migration (shared Postgres core + row-level security, column grants and
 * guarded database functions), pgTAP tests, `supabase-js` calls from the frontend.
 */
export const supabaseEmitter: StackEmitter = {
  id: 'supabase',
  files: (c, revision) => compileBackendFiles(c, revision),
  adapters: (c) => adapterMap(c),
  phaseLines: (c, phase, testCount) => phaseLines(c, phase, testCount),
  probes: (i) => [
    ...dataProbes(i),
    ...operationProbes(i),
    ...flowProbes(i),
    ...hardeningProbes(),
    ...connectProbes(i),
  ],
  testCount: (c) => compilePgTap(c).assertions,
  testCommand: 'supabase test db',
};
