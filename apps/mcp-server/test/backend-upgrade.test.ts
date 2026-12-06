import { CONTRACT_COMPILER_VERSION } from '@go-ship/core';
import { backendContractBasis, ensureBackendContract } from '@go-ship/services';
import type { BackendContract, Policy } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/* C0 tasks 8–9: a contract stored by an older compiler is upgraded without any AI call. */

const wide: Policy[] = [
  // What the b5.4 compiler gave a "staff" role in a tenantless app (staff → all, staff delete).
  { entity: 'Appointment', action: 'read', role: 'Barber', condition: 'all', where: [] },
  { entity: 'Appointment', action: 'delete', role: 'Barber', condition: 'all', where: [] },
];

describe('Backend Contract upgrade without AI (C0)', () => {
  it('re-validates a b5.4 contract, narrows its access and reports the security update', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    const id = await planned(call);
    const current = await ensureBackendContract(ctx, id);
    // A fixture copy of a b5.4 revision: same inputs, the old compiler and its wider policies.
    const old: BackendContract = {
      ...current,
      revision: current.revision + 1,
      compilerVersion: 'b5.4',
      basis: await backendContractBasis(ctx, id, 'b5.4'),
      policies: [...current.policies, ...wide],
      validation: [],
    };
    ctx.repos.backendContracts.insert(old);
    const drafts = n.draft;

    const plan = (await call('backend_plan', { projectId: id })).data;
    expect(n.draft).toBe(drafts); // zero AI calls
    expect(plan.contract.revision).toBe(old.revision + 1);
    expect(plan.contract.compilerVersion).toBe(CONTRACT_COMPILER_VERSION);
    expect(plan.contract.policies).not.toContainEqual(wide[0]);
    expect(plan.contract.policies.some((p: Policy) => p.action === 'delete')).toBe(false);
    expect(plan.securityUpdate.fromRevision).toBe(old.revision);
    expect(plan.securityUpdate.changes).toEqual(
      expect.arrayContaining([
        'Barber may no longer read Appointment rows (every row).',
        'Barber may no longer delete Appointment rows (every row).',
      ]),
    );
    // Cached afterwards: the next plan is the same revision, still no AI call.
    await call('backend_plan', { projectId: id });
    expect(n.draft).toBe(drafts);
    expect(ctx.repos.backendContracts.latest(id)!.revision).toBe(old.revision + 1);
  });

  it('lists operations the upgrade holds', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    const id = await planned(call);
    const current = await ensureBackendContract(ctx, id);
    // The stored revision predates holds: no validation, so nothing was held.
    ctx.repos.backendContracts.insert({
      ...current,
      revision: current.revision + 1,
      compilerVersion: 'b5.4',
      basis: await backendContractBasis(ctx, id, 'b5.4'),
      validation: [],
    });
    const plan = (await call('backend_plan', { projectId: id })).data;
    expect(n.draft).toBe(1);
    expect(plan.securityUpdate.changes.join('\n')).toMatch(/listAppointments is held/);
  });

  it('the pack after an upgrade carries the security update: files, steps and the removed access', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    const id = await planned(call);
    const current = await ensureBackendContract(ctx, id);
    const old: BackendContract = {
      ...current,
      revision: current.revision + 1,
      compilerVersion: 'b5.4',
      basis: await backendContractBasis(ctx, id, 'b5.4'),
      policies: [...current.policies, ...wide],
      validation: [],
    };
    ctx.repos.backendContracts.insert(old);
    const pack = (await call('generate_backend_prompt', { projectId: id })).data;
    const paths = pack.files.map((f: { path: string }) => f.path);
    const r = old.revision + 1;
    expect(paths).toEqual(
      expect.arrayContaining([
        `supabase/migrations/200001010000${r}0_goship_r${r}.sql`,
        `goship/preflight/r${r}.sql`,
        'goship/preflight/installed.sql',
        `goship/adopt/r${old.revision}.sql`,
      ]),
    );
    expect(paths.some((p: string) => /_backend_contract_security\.sql$/.test(p))).toBe(false);
    const sql = pack.files.find((f: { path: string }) =>
      f.path.endsWith(`_goship_r${r}.sql`),
    ).content;
    expect(sql).toContain("'appointments_delete_authenticated'");
    expect(pack.securityUpdate.changes).toEqual(
      expect.arrayContaining([expect.stringMatching(/Barber could delete Appointment rows/)]),
    );
    const first = pack.phases[0].markdown as string;
    expect(first).toMatch(/## Security update/);
    expect(first).toMatch(/does not change an app you already deployed/);
    expect(first).toMatch(/Go Ship never changes your production database/);
  });
});
