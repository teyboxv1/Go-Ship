import type { BackendContractContent } from '@go-ship/schemas';
import { compileSample } from './test-compile';
import { SAMPLES } from './test-fixtures';
import { workshop } from './test-fixtures-effects';
import { GRANT_FIXTURES, withConfirmedGrants } from './test-fixtures-grants';
import { marketplaceSellers } from './test-fixtures-seller';
import { typedSample } from './test-fixtures-typed';
import { UNFAMILIAR } from './test-fixtures-unfamiliar';
import { contractBlocked, operationBlocks } from './validate';

/*
 * C3-D2 (plan §4, §9.6): the operation- and contract-level state of every sample run CI generates
 * (the same runs as scripts/backend-samples/emit.ts), for the metamorphic release test (tests only).
 */

export interface RunState {
  /** Failed findings that block the whole contract (`code:subject`). */
  blocked: string[];
  /** Held operations and the codes that hold them (sorted, unique). */
  held: Record<string, string[]>;
  /** Operations Go Ship generates (not held), in contract order. */
  free: string[];
}

export function releaseRuns(): { name: string; contract: BackendContractContent }[] {
  return [
    ...[...SAMPLES, marketplaceSellers].map((s) => ({ name: s.name, contract: compileSample(s) })),
    ...GRANT_FIXTURES.map((fx) => ({
      name: fx.name,
      contract: withConfirmedGrants(fx, compileSample(fx.sample)),
    })),
    ...[...SAMPLES, ...UNFAMILIAR, workshop].map((s) => ({
      name: `${s.name}-typed`,
      contract: compileSample(typedSample(s)),
    })),
  ];
}

export function stateOf(c: BackendContractContent): RunState {
  const held: Record<string, string[]> = {};
  for (const f of operationBlocks(c)) (held[f.subject] ??= []).push(f.code);
  const sorted = Object.fromEntries(
    Object.keys(held)
      .sort()
      .map((k) => [k, [...new Set(held[k])].sort()]),
  );
  return {
    blocked: contractBlocked(c).map((f) => `${f.code}:${f.subject}`),
    held: sorted,
    free: c.operations.map((o) => o.id).filter((o) => !held[o]),
  };
}
