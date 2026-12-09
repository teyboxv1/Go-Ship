import { contractPromptHashes, promptHash } from '@go-ship/ai';
import {
  CONTRACT_COMPILER_VERSION,
  MIGRATION_UNSUPPORTED,
  contractBlocked,
  readStoredContract,
  structureDelta,
} from '@go-ship/core';
import { backendContractBasis, ensureBackendContract } from '@go-ship/services';
import type { BackendContract, StoredContractDraft } from '@go-ship/schemas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/*
 * T-COMPAT-1, C1 checkpoint B: rows stored by b5.4, b5.5 (C0) and checkpoint A become v2 contracts
 * with zero AI calls. The stored rows are read through the upgrader, never rewritten; every effect
 * not declared by the AI is labelled (structural or legacy-inferred); the database structure does
 * not change. Since checkpoint C the pack carries the delta from the stored revision.
 */

const FIX = join(__dirname, '../../../packages/core/src/backend/__fixtures__');
const fixture = (path: string) => JSON.parse(readFileSync(join(FIX, path), 'utf8')) as object;

/** The pre-C1 prompt (b5.5 / C0): in the lineage, not the current one. */
const earlierPrompt = () =>
  contractPromptHashes().find((h) => h !== promptHash('backend-contract'))!;

async function setup() {
  const n = { spec: 0, draft: 0 };
  const { call, ctx } = await connectTestClient(counted(n));
  const id = await planned(call);
  const current = await ensureBackendContract(ctx, id);
  return { n, call, ctx, id, current, drafts: n.draft };
}

/** A v1 row exactly as b5.4 / b5.5 stored it (version 1, string owner paths). */
async function storeV1(
  s: Awaited<ReturnType<typeof setup>>,
  file: string,
  compiler: string,
): Promise<{ raw: object; revision: number }> {
  const revision = s.current.revision + 1;
  const raw = {
    ...fixture(file),
    projectId: s.id,
    revision,
    basis: await backendContractBasis(s.ctx, s.id, compiler, undefined, earlierPrompt()),
    createdAt: '2026-11-01T00:00:00.000Z',
  };
  expect((raw as unknown as { version: number }).version).toBe(1);
  s.ctx.repos.backendContracts.insert(raw as never); // stored as JSON, as it was
  return { raw, revision };
}

describe('T-COMPAT-1 (C1 checkpoint B): stored contracts → v2, no AI', () => {
  for (const [label, file, compiler] of [
    ['b5.4', 'b5.4/barber.contract.json', 'b5.4'],
    ['b5.5 (C0)', 'b5.5/barber.supabase.contract.json', 'b5.5'],
  ] as const)
    it(`${label} row → current: zero AI calls, labelled effects, structure unchanged, row untouched`, async () => {
      const s = await setup();
      const { raw, revision } = await storeV1(s, file, compiler);
      const asStored = readStoredContract(raw);
      const plan = (await s.call('backend_plan', { projectId: s.id })).data;
      expect(s.n.draft).toBe(s.drafts); // zero AI calls

      const next: BackendContract = s.ctx.repos.backendContracts.latest(s.id)!;
      expect(next.revision).toBe(revision + 1);
      expect(next.version).toBe(4); // C3-A: read and recompiled as v4
      // C2-A: the upgrade proposes grants for the policies; it never confirms one.
      expect(next.grants.length).toBeGreaterThan(0);
      expect(next.grants.every((g) => g.status !== 'confirmed' && g.confirmation === null)).toBe(
        true,
      );
      expect(next.compilerVersion).toBe(CONTRACT_COMPILER_VERSION);
      expect(plan.contract.revision).toBe(revision + 1);
      // Every effect is labelled: nothing undeclared passes as declared.
      expect(next.operations.every((o) => o.effectSource !== 'declared')).toBe(true);
      const inferred = next.operations.filter((o) => o.effectSource === 'legacy-inferred');
      for (const o of inferred)
        expect(next.validation).toContainEqual(
          expect.objectContaining({ code: 'effect-legacy-inferred', subject: o.id }),
        );
      // Semantics: the tables are what the stored row had; no structure hold.
      expect(structureDelta(asStored, next)).toEqual([]);
      // Checkpoint B's whole-upgrade hold is gone (C); nothing to migrate structurally here.
      expect(next.validation.some((f) => f.code === 'upgrade-structure-held')).toBe(false);
      const pack = (await s.call('generate_backend_prompt', { projectId: s.id })).data;
      expect(pack.blocked.some((f: { code: string }) => f.code === MIGRATION_UNSUPPORTED)).toBe(
        false,
      );
      // C: the stored revision is the start of the chain: a delta into the upgraded revision.
      expect(pack.files.map((f: { path: string }) => f.path)).toContain(
        `goship/preflight/r${revision + 1}.sql`,
      );
      expect(next.entities.map((e) => e.table)).toEqual(asStored.entities.map((e) => e.table));
      expect(next.operations.map((o) => o.id)).toEqual(asStored.operations.map((o) => o.id));
      // Provenance: the upgrade names the revision and compiler it came from.
      expect(next.validation).toContainEqual(
        expect.objectContaining({ code: 'upgraded', subject: `${revision}` }),
      );
      const row = s.ctx.repos.backendContracts.latestWithDraft(s.id)!;
      expect(row.draft).toMatchObject({ kind: 'reconstructed', fromRevision: revision });
      // The stored v1 row is still there, read the same way (never rewritten).
      const kept = s.ctx.repos.backendContracts.before(s.id, revision + 1).at(-1)!;
      expect(kept).toEqual(asStored);
      // Afterwards: cached, still no AI.
      await s.call('backend_plan', { projectId: s.id });
      expect(s.n.draft).toBe(s.drafts);
    });

  it('checkpoint A row (stored AI draft without effects) → v2 from the draft: same semantics, no AI', async () => {
    const s = await setup();
    const row = s.ctx.repos.backendContracts.latestWithDraft(s.id)!;
    if (row.draft?.kind !== 'ai') throw new Error('expected an AI draft');
    // As checkpoint A stored it: compiler b5.5, the AI draft as the old prompt returned it.
    const aDraft: StoredContractDraft = {
      ...row.draft,
      promptHash: earlierPrompt(),
      draft: {
        ...row.draft.draft,
        operations: row.draft.draft.operations.map(({ effect: _e, ...o }) => o),
      },
    };
    s.ctx.repos.backendContracts.insert(
      { ...s.current, revision: s.current.revision + 1, compilerVersion: 'b5.5', basis: 'a-row' },
      { draft: aDraft, aiBasis: row.aiBasis },
    );
    const got = await ensureBackendContract(s.ctx, s.id);
    expect(s.n.draft).toBe(s.drafts); // zero AI calls
    expect(got.revision).toBe(s.current.revision + 2);
    // The draft is kept as stored (no effects added to it).
    expect(s.ctx.repos.backendContracts.latestWithDraft(s.id)!.draft).toEqual(aDraft);
    // Same effects, transports, policies and tables as the declared draft: only the label differs.
    const sem = (c: BackendContract) =>
      c.operations.map((o) => `${o.id} ${o.effect} ${o.transport} ${o.target.entity}`);
    expect(sem(got)).toEqual(sem(s.current));
    expect(got.policies).toEqual(s.current.policies);
    expect(structureDelta(s.current, got)).toEqual([]);
    expect(got.operations.map((o) => o.effectSource)).not.toContain('declared');
    expect(contractBlocked(got)).toEqual(contractBlocked(s.current));
  });
});
