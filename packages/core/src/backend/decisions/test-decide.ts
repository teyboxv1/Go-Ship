import type {
  BackendContractContent,
  PermissionDecisionInput,
  PermissionDecisionView,
} from '@go-ship/schemas';
import { heldOperations } from '../validate';
import { applyDecisions, type Actor } from './apply';
import { decisionViews } from './view';

/*
 * C2-E test helpers: a stored revision chain and decisions submitted the way the web and MCP do
 * (the grant id with the meaning and context hashes the person was shown).
 */

type C = BackendContractContent;
export type Choice = Omit<PermissionDecisionInput, 'grant' | 'semantics' | 'context'>;

export const OWNER: Actor = { by: 'user:owner', at: '2026-12-07T10:00:00.000Z', channel: 'web' };

export interface Chain {
  latest: C & { revision: number };
  stored: C[];
}

export const chainOf = (c: C): Chain => ({ latest: { ...c, revision: 1 }, stored: [] });

export function viewOf(c: C, grant: string): PermissionDecisionView {
  const v = decisionViews(c).find((d) => d.grant === grant);
  if (!v) throw new Error(`${grant} is not shown`);
  return v;
}

export const refOf = (v: PermissionDecisionView) => ({
  grant: v.grant,
  semantics: v.semantics,
  context: v.context,
});

/** Submits decisions on the chain's latest revision and returns the next chain. */
export function decide(chain: Chain, ...ds: [string, Choice][]): Chain {
  const decisions = ds.map(([g, x]) => ({ ...refOf(viewOf(chain.latest, g)), ...x }));
  const out = applyDecisions(
    chain.latest,
    chain.stored,
    { projectId: 'p', revision: chain.latest.revision, decisions },
    OWNER,
  );
  if (!out.changed) return chain;
  return {
    latest: { ...out.content, revision: chain.latest.revision + 1 },
    stored: [...chain.stored, chain.latest],
  };
}

export const heldOf = (c: C) => [...heldOperations(c)].sort();

export const failedFor = (c: C, op: string) =>
  c.validation
    .filter((f) => f.subject === op && f.status === 'failed')
    .map((f) => f.code)
    .sort();
