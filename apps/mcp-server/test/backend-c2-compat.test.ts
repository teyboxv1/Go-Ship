import { CONTRACT_COMPILER_VERSION, readStoredContract } from '@go-ship/core';
import { backendContractBasesUnder, ensureBackendContract } from '@go-ship/services';
import type { StoredContractDraft } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/*
 * T-COMPAT-2, C2 checkpoint A: a v2 row stored by C1 (compiler c1.b, the C1 prompt, a draft with
 * no permissions) stays the project's contract. Go Ship's own prompt change makes no new
 * revision and no AI call; the row reads as v3 with grants proposed from its policies, and is
 * never rewritten.
 */

/** The C1 checkpoint B prompt (LF checkout): in the lineage, not the current one. */
const C1_PROMPT = '97aa2e2d9dbb';

describe('T-COMPAT-2 (C2-A): a stored C1 v2 row', () => {
  it('stays cached and reads as v4, with zero AI calls and no new revision', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    const id = await planned(call);
    const current = await ensureBackendContract(ctx, id);
    const drafts = n.draft;
    const row = ctx.repos.backendContracts.latestWithDraft(id)!;
    if (row.draft?.kind !== 'ai') throw new Error('expected an AI draft');
    const c1Draft = structuredClone(row.draft.draft);
    delete c1Draft.permissions; // C1 drafts had none
    const draft: StoredContractDraft = { ...row.draft, promptHash: C1_PROMPT, draft: c1Draft };
    const rest: Partial<typeof current> = structuredClone(current);
    delete rest.grants; // v2 rows had none
    const revision = current.revision + 1;
    const bases = await backendContractBasesUnder(ctx, id, C1_PROMPT);
    const v2 = {
      ...rest,
      version: 2,
      revision,
      compilerVersion: CONTRACT_COMPILER_VERSION,
      basis: bases.basis,
    };
    const stored = structuredClone(v2);
    ctx.repos.backendContracts.insert(v2 as never, { draft, aiBasis: bases.aiBasis });

    await call('backend_plan', { projectId: id });
    const got = await ensureBackendContract(ctx, id);
    expect(n.draft).toBe(drafts); // zero AI calls
    expect(got.revision).toBe(revision); // no new revision
    expect(got.version).toBe(4); // C3-A: v2 → v3 → v4 on read, typed from structure
    expect(got.upgradedFrom).toEqual({ version: 2, compilerVersion: CONTRACT_COMPILER_VERSION });
    expect(got.policies).toEqual(current.policies);
    expect(got.grants.length).toBeGreaterThan(0);
    for (const g of got.grants) {
      expect(g.source.kind).toBe('policy');
      expect(g.confirmation).toBeNull();
      expect(g.status).toBe('proposed');
    }
    // The row is what C1 stored; reading it again gives the same contract.
    expect(v2).toEqual(stored);
    expect(readStoredContract(stored)).toEqual(got);
  });
});
