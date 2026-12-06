import { ContractDraftAiCallSchema, ContractDraftAiOutputSchema } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { contractDraftVars } from './contract-draft-vars';
import { fakeContractDraft } from './fake-contract-draft';
import { fillTemplate, loadPrompt, promptHash } from './template';
import type { ContractDraftInput } from './types';

const input: ContractDraftInput = {
  language: 'en',
  tool: 'Claude Code',
  target: 'Supabase (managed Postgres)',
  projectName: 'Barber Booking',
  summary: 'Customers book a barber and a time slot.',
  entities: [
    'Barber: name (text)',
    'Appointment: barberId→Barber, startsAt (timestamptz), status: pending|confirmed|cancelled',
  ],
  roles: ['Customer (user)', 'Barber (staff)'],
  rules: ['R1 [Booking] given a free slot; when booked; then it is taken'],
  actions: ['Book (Customer): Confirm → appointment created'],
  journeys: ['Customer: pick barber → pick time → confirm'],
  capabilities: 'concurrency: high, identity: high',
  guestAllowed: false,
};

describe('backend contract AI step', () => {
  it('keeps the draft schema small enough for structured outputs', () => {
    const json = JSON.stringify(z.toJSONSchema(ContractDraftAiCallSchema));
    const typed = json.match(/"type":"(string|number|array|object)"/g) ?? [];
    // build-spec (59) was accepted by the real API; stay well below it.
    expect(typed.length).toBeLessThanOrEqual(40);
  });

  it('fills every template variable', () => {
    const text = fillTemplate(loadPrompt('backend-contract'), contractDraftVars(input));
    expect(text).toContain('Appointment: barberId→Barber');
    expect(text).toContain('sign-in required');
  });

  it('asks every operation for its effect (C1), in the prompt and the call schema', () => {
    const text = fillTemplate(loadPrompt('backend-contract'), contractDraftVars(input));
    expect(text).toContain('`effect`');
    expect(text).toContain('never from its name');
    const op = fakeContractDraft(input).operations[0]!;
    const noEffect = { ...op, effect: undefined };
    expect(
      ContractDraftAiCallSchema.safeParse({ ...fakeContractDraft(input), operations: [noEffect] })
        .success,
    ).toBe(false);
    // Drafts stored before C1 checkpoint B (no effects) still parse as stored drafts.
    expect(
      ContractDraftAiOutputSchema.safeParse({ ...fakeContractDraft(input), operations: [noEffect] })
        .success,
    ).toBe(true);
  });

  it('hashes the template for cache keys', () => {
    expect(promptHash('backend-contract')).toMatch(/^[0-9a-f]{12}$/);
  });

  it('fake draft is valid and covers each rule, state field and owned table', () => {
    const d = ContractDraftAiCallSchema.parse(fakeContractDraft(input));
    expect(d.operations.map((o) => o.effect)).toEqual([
      'read',
      'create',
      'read',
      'create',
      'transition',
    ]);
    expect(d.invariants.map((x) => x.rule)).toEqual(['R1']);
    expect(d.stateMachines[0]).toMatch(/^Appointment\.status: pending>confirmed by Barber/);
    expect(d.ownership).toEqual(['Appointment: customer']);
    expect(d.operations.find((o) => o.name === 'createAppointment')?.concurrency).toBe(
      'unique:Appointment(barberId,startsAt)',
    );
  });
});
