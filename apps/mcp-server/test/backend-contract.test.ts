import { contractBlocked, heldOperations, uniqueColumns } from '@go-ship/core';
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
    const appointment = c.entities.find((e) => e.name === 'Appointment')!;
    expect(c.version).toBe(4);
    // C3-A: every rule is typed, a contract, or unresolved with a closed decision.
    for (const v of c.invariants) {
      expect(v.typing).toBeDefined();
      if (v.typing!.state === 'unresolved')
        expect(c.unresolved.some((d) => d.subject === v.id && d.default === 'closed')).toBe(true);
    }
    // C1: uniques are typed field references; as columns they are what b5.5 stored.
    expect(appointment.uniques.map((g) => uniqueColumns(appointment, g))).toContainEqual([
      'barber_id',
      'starts_at',
    ]);
    // The fake AI declares every effect (C1): none is inferred from a name.
    expect(c.operations.filter((o) => o.effectSource === 'legacy-inferred')).toEqual([]);
    expect(n.draft).toBe(1);
    // All 12 validation passes ran, and nothing blocks the contract.
    expect(new Set(c.validation.map((f) => f.pass)).size).toBe(12);
    expect(contractBlocked(c)).toEqual([]);
    // C0: a Barber acting on every customer's appointments is held until a permission question.
    expect([...heldOperations(c)].sort()).toEqual([
      'createBarber',
      'listAppointments',
      'updateAppointmentStatus',
    ]);
  });

  it('C2-A: turns the fake AI draft permissions into proposals that no one has confirmed', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    const c = await ensureBackendContract(ctx, await planned(call));
    const drafted = c.grants.filter((g) => g.source.kind === 'draft');
    expect(drafted.length).toBeGreaterThan(0);
    for (const g of c.grants) {
      expect(g.confirmation).toBeNull();
      expect(['proposed', 'unresolved']).toContain(g.status);
    }
    // "anyone" is the signed-out caller; every other line names an exact role of this app.
    expect(drafted.some((g) => g.principal.kind === 'anonymous' && g.status === 'proposed')).toBe(
      true,
    );
    const roles = new Set(c.roles.map((r) => r.name));
    for (const g of drafted)
      if (g.principal.kind === 'role') expect(roles.has(g.principal.role)).toBe(true);
    // The policies still decide: each one has its own proposal next to the draft's.
    expect(c.grants.some((g) => g.source.kind === 'policy')).toBe(true);
    expect(n.draft).toBe(1);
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

describe('Backend Contract repair pass (S4 known issue)', () => {
  it('sends failed checks back to the AI once before showing "blocked"', async () => {
    const n = { spec: 0, draft: 0 };
    const base = counted(n);
    const seen: (string[] | undefined)[] = [];
    const ai = {
      ...base,
      async contractDraft(i: Parameters<typeof base.contractDraft>[0]) {
        seen.push(i.repair?.failed);
        const d = await base.contractDraft(i);
        // The first draft forgets the slot guard: two customers could book the same slot (a failed check).
        return i.repair
          ? d
          : {
              ...d,
              operations: d.operations.map((o) => ({ ...o, concurrency: 'none' })),
            };
      },
    };
    const { call, ctx } = await connectTestClient(ai);
    const id = await planned(call);
    const c = await ensureBackendContract(ctx, id);
    expect(n.draft).toBe(2);
    expect(seen[0]).toBeUndefined();
    expect(seen[1]!.join(' ')).toMatch(/taken twice/);
    // Held operations are permission questions for the user, never sent to the AI to repair.
    expect(seen[1]!.join(' ')).not.toMatch(/held/);
    expect(contractBlocked(c)).toEqual([]);
  });

  it('does not call the AI again when the first draft passes', async () => {
    const n = { spec: 0, draft: 0 };
    const { call, ctx } = await connectTestClient(counted(n));
    await ensureBackendContract(ctx, await planned(call));
    expect(n.draft).toBe(1);
  });
});
