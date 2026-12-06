import { contractPromptHashes, promptHash } from '@go-ship/ai';
import { CONTRACT_COMPILER_VERSION } from '@go-ship/core';
import { backendContractBasis, ensureBackendContract } from '@go-ship/services';
import type { BackendContract, Policy } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/*
 * C1 checkpoint A: the draft is stored with each revision, and Go Ship recompiles without AI
 * whenever the AI inputs did not change: fresh installs, b5.4 rows, C0 rows, Go Ship's own prompt
 * updates. Every case counts the AI draft calls.
 */

const wide: Policy = {
  entity: 'Appointment',
  action: 'delete',
  role: 'Barber',
  condition: 'all',
  where: [],
};

/** A compatible earlier prompt: in the lineage, but not the current one. */
const earlierPrompt = () =>
  contractPromptHashes().find((h) => h !== promptHash('backend-contract'))!;

async function setup() {
  const n = { spec: 0, draft: 0 };
  const { call, ctx } = await connectTestClient(counted(n));
  const id = await planned(call);
  const current = await ensureBackendContract(ctx, id);
  return { n, call, ctx, id, current, drafts: n.draft };
}

describe('C1 stored drafts and stable recompilation', () => {
  it('fresh install: stores the AI draft with its provenance and AI basis, then stays cached', async () => {
    const { n, ctx, id, current, drafts } = await setup();
    expect(drafts).toBe(1);
    const row = ctx.repos.backendContracts.latestWithDraft(id)!;
    expect(row.draft).toMatchObject({
      kind: 'ai',
      promptHash: promptHash('backend-contract'),
      model: 'fake',
      revision: current.revision,
    });
    expect(row.aiBasis).toMatch(/^[0-9a-f]{16}$/);
    expect((await ensureBackendContract(ctx, id)).revision).toBe(current.revision);
    expect(n.draft).toBe(drafts);
  });

  it('b5.4 → current: upgrades without AI, keeps a labelled reconstruction and the security update', async () => {
    const { n, call, ctx, id, current, drafts } = await setup();
    // As Go Ship stored it before C1: older compiler, the earlier line-ending prompt, wider access.
    const old: BackendContract = {
      ...current,
      revision: current.revision + 1,
      compilerVersion: 'b5.4',
      basis: await backendContractBasis(ctx, id, 'b5.4', undefined, earlierPrompt()),
      policies: [...current.policies, wide],
      validation: [],
    };
    ctx.repos.backendContracts.insert(old);
    const plan = (await call('backend_plan', { projectId: id })).data;
    expect(n.draft).toBe(drafts); // zero AI calls
    expect(plan.contract.revision).toBe(old.revision + 1);
    expect(plan.contract.compilerVersion).toBe(CONTRACT_COMPILER_VERSION);
    expect(plan.contract.policies).not.toContainEqual(wide);
    expect(plan.securityUpdate.changes).toEqual(
      expect.arrayContaining(['Barber may no longer delete Appointment rows (every row).']),
    );
    const row = ctx.repos.backendContracts.latestWithDraft(id)!;
    expect(row.draft).toMatchObject({
      kind: 'reconstructed',
      fromRevision: old.revision,
      compiler: 'b5.4',
    });
    expect(row.draft?.kind === 'reconstructed' && row.draft.lost.length).toBeGreaterThan(0);
    expect(row.aiBasis).not.toBeNull();
    // Afterwards: cached, still no AI.
    await call('backend_plan', { projectId: id });
    expect(n.draft).toBe(drafts);
    expect(ctx.repos.backendContracts.latest(id)!.revision).toBe(old.revision + 1);
  });

  it('C0 → current: a row stored by this compiler is current, whichever prompt line it has', async () => {
    const { n, ctx, id, current, drafts } = await setup();
    const c0 = {
      ...current,
      revision: current.revision + 1,
      basis: await backendContractBasis(
        ctx,
        id,
        CONTRACT_COMPILER_VERSION,
        undefined,
        earlierPrompt(),
      ),
    };
    ctx.repos.backendContracts.insert(c0);
    const got = await ensureBackendContract(ctx, id);
    expect(got).toEqual(c0); // same revision, not rewritten, no new row
    expect(n.draft).toBe(drafts);
  });

  it('only compile inputs changed: recompiles from the stored AI draft, same content, no AI', async () => {
    const { n, ctx, id, current, drafts } = await setup();
    const row = ctx.repos.backendContracts.latestWithDraft(id)!;
    ctx.repos.backendContracts.insert(
      { ...current, revision: current.revision + 1, basis: 'compiled-by-another-compiler' },
      { draft: row.draft, aiBasis: row.aiBasis },
    );
    const got = await ensureBackendContract(ctx, id);
    expect(n.draft).toBe(drafts);
    expect(got.revision).toBe(current.revision + 2);
    for (const k of ['entities', 'operations', 'policies', 'invariants', 'stateMachines'] as const)
      expect(got[k]).toEqual(current[k]);
    expect(
      got.validation.some((f) => f.code === 'upgraded' && /stored draft/.test(f.message)),
    ).toBe(true);
    expect(ctx.repos.backendContracts.latestWithDraft(id)!.draft).toEqual(row.draft);
  });

  it('re-drafts when the AI inputs changed, or the stored prompt is unknown', async () => {
    const { n, ctx, id, current, drafts } = await setup();
    const row = ctx.repos.backendContracts.latestWithDraft(id)!;
    ctx.repos.backendContracts.insert(
      { ...current, revision: current.revision + 1, basis: 'x' },
      { draft: row.draft, aiBasis: 'another-spec' },
    );
    await ensureBackendContract(ctx, id);
    expect(n.draft).toBe(drafts + 1);
    const latest = ctx.repos.backendContracts.latest(id)!;
    ctx.repos.backendContracts.insert({
      ...latest,
      revision: latest.revision + 1,
      compilerVersion: 'b5.4',
      basis: await backendContractBasis(ctx, id, 'b5.4', undefined, '000000000000'),
    });
    await ensureBackendContract(ctx, id);
    expect(n.draft).toBe(drafts + 2);
  });
});
