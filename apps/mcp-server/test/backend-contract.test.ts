import { ensureBackendContract } from '@go-ship/services';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

describe('Phase 2 — Backend Contract (service)', () => {
  it('compiles a Supabase contract with every rule traced, from one AI draft', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    const id = await planned(call);
    const c = await ensureBackendContract(ctx, id);
    expect(c.target).toBe('supabase');
    expect(c.revision).toBe(1);
    expect(c.invariants.map((v) => v.source)).toContain('R1');
    expect(c.entities.find((e) => e.name === 'Appointment')!.uniques).toContainEqual([
      'barber_id',
      'starts_at',
    ]);
    expect(n.draft).toBe(1);
    // All 12 validation passes ran, and nothing blocks the contract.
    expect(new Set(c.validation.map((f) => f.pass)).size).toBe(12);
    expect(c.validation.filter((f) => f.status === 'failed')).toEqual([]);
  });

  it('is cached until an input changes, then adds a new revision', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    const id = await planned(call);
    await ensureBackendContract(ctx, id);
    await ensureBackendContract(ctx, id);
    expect(n.draft).toBe(1);

    // A different tool changes the spec basis and the tool's backend facts.
    const next = await ensureBackendContract(ctx, id, 'claude-code');
    expect(n.draft).toBe(2);
    expect(next.revision).toBe(2);
    expect(next.target).toBe('supabase');
    expect(ctx.repos.backendContracts.history(id).map((h) => h.revision)).toEqual([2, 1]);
  });
});
