import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../../prompt/conflicts';
import { capabilityProfile } from '../capabilities';
import { compileContract } from '../contract';
import { SUPABASE } from '../test-fixture-helpers';
import { SAMPLES, barber, marketplace, perfume, travel, type Sample } from '../test-fixtures';
import { contractBlocked, validateContract } from '.';

function raw(s: Sample, guest = allowsGuestCheckout(s.blueprint)) {
  const caps = capabilityProfile(s.blueprint, s.spec, null);
  return compileContract({
    spec: s.spec,
    caps,
    selection: SUPABASE,
    guestAllowed: guest,
    draft: s.draft,
  });
}
const codes = (c: BackendContractContent, status: string) =>
  c.validation.filter((f) => f.status === status).map((f) => f.code);

describe('validation passes', () => {
  it('reports every one of the 12 passes, and no sample is blocked', () => {
    for (const s of SAMPLES) {
      const v = validateContract(raw(s));
      expect(new Set(v.validation.map((f) => f.pass))).toEqual(
        new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      );
      expect(contractBlocked(v)).toEqual([]);
    }
  });

  it('closes a public checkout when guests may not check out (pass 12)', () => {
    const v = validateContract(raw(travel, false));
    expect(v.operations.find((o) => o.id === 'createBooking')!.exposure).toBe('authenticated');
    expect(codes(v, 'autofix')).toContain('guest-closed');
  });

  it('drops server-set fields from inputs (pass 5)', () => {
    const c = raw(barber);
    c.operations[1]!.input.push('status', 'customerId', 'id');
    const v = validateContract(c);
    expect(v.operations[1]!.input).toEqual(['barber', 'startsAt', 'endsAt']);
    expect(codes(v, 'autofix')).toContain('server-field');
  });

  it('stores money as integers and snapshots sale prices (pass 8)', () => {
    const v = validateContract(raw(perfume));
    const line = v.entities.find((e) => e.name === 'OrderItem')!;
    expect(line.fields.find((f) => f.name === 'unitPrice')).toMatchObject({
      type: 'money',
      snapshotOf: 'Perfume.price',
    });
  });

  it('flags unreachable states and missing operations (pass 6)', () => {
    const v = validateContract(raw(barber));
    expect(codes(v, 'judgment')).toEqual(expect.arrayContaining(['no-operation']));
    const c = raw(barber);
    c.stateMachines[0]!.transitions = c.stateMachines[0]!.transitions.slice(0, 1);
    expect(codes(validateContract(c), 'judgment')).toContain('unreachable');
  });

  it('fails when contested slots have no guard (pass 7)', () => {
    const c = raw(barber);
    c.entities.forEach((e) => {
      e.uniques = [];
      e.exclusions = [];
    });
    c.operations.forEach((o) => delete o.transaction);
    // C0: the slot rule (constraint on Appointment(barber, startsAt)) now has no artifact either.
    expect(contractBlocked(validateContract(c)).map((f) => f.code)).toEqual([
      'invariant-unenforced',
      'unguarded',
    ]);
  });

  it('keeps copies on records as snapshots, and suspects copies elsewhere (pass 9)', () => {
    const c = raw(barber);
    const appt = c.entities.find((e) => e.name === 'Appointment')!;
    appt.fields.push({
      ...appt.fields[1]!,
      name: 'barberName',
      column: 'barber_name',
      type: 'text',
      ref: undefined,
    });
    const v = validateContract(c);
    expect(
      v.entities
        .find((e) => e.name === 'Appointment')!
        .fields.find((f) => f.column === 'barber_name'),
    ).toMatchObject({ snapshotOf: 'Barber.name', serverOnly: true });

    const m = raw(marketplace);
    const listing = m.entities.find((e) => e.name === 'Listing')!;
    listing.fields.push({
      ...listing.fields[1]!,
      name: 'storeName',
      column: 'store_name',
      type: 'text',
      ref: undefined,
    });
    expect(codes(validateContract(m), 'judgment')).toContain('transitive');
  });

  it('asks for expand → migrate → contract on destructive changes (pass 11)', () => {
    const before = validateContract(raw(barber));
    const after = raw(barber);
    after.entities[0]!.fields = after.entities[0]!.fields.filter((f) => f.name !== 'name');
    expect(codes(validateContract(after, before), 'judgment')).toContain('drop-column');
  });
});
