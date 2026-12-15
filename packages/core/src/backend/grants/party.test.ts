import { BackendContractContentSchema, type BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import fixture from '../__fixtures__/v1/toollib-contract.json';
import { personOf } from '../decisions/sentence';
import { runtimeContract } from '../stacks/typescript/runtime-contract';
import { readConflicts } from './activate-fields';
import { compileGaps, grantPolicies, partyColumn } from './compile-grant';
import { ownerFrom } from './party';

/*
 * V1: rows with two people on them (the tool library's bookings: the tool's owner and the
 * borrower), from the real contract the AI drafted for an unfamiliar idea.
 */

const ts = BackendContractContentSchema.parse(fixture);
const on = (target: BackendContractContent['target']): BackendContractContent => ({
  ...ts,
  target,
});
const grant = (id: string) => ts.grants.find((g) => g.id === id)!;
const booking = ts.entities.find((e) => e.name === 'Booking')!;
// The borrower's own permissions, drafted along Booking.borrowerId (not its owner path).
const borrowerCreate = grant('G-2009a390');
const borrowerRead = grant('G-ffbbff08');

describe('party permissions', () => {
  it('compile on the own-server stacks along the second person, never on Supabase', () => {
    for (const target of ['typescript', 'laravel'] as const) {
      expect(partyColumn(on(target), borrowerRead)).toBe('borrower_id');
      expect(compileGaps(on(target), borrowerRead)).toEqual([]);
      expect(grantPolicies(on(target), borrowerRead)).toMatchObject([
        { entity: 'Booking', action: 'read', condition: 'own', party: 'borrower_id' },
      ]);
    }
    expect(partyColumn(on('supabase'), borrowerRead)).toBeNull();
    expect(compileGaps(on('supabase'), borrowerRead).join(' ')).toMatch(/only along Booking/);
    expect(grantPolicies(on('supabase'), borrowerRead)).toEqual([]);
  });

  it('a row the borrower adds takes its owner from the one linked row with the same owner', () => {
    expect(ownerFrom(ts, booking, 'borrower_id')).toEqual({
      column: 'tool_id',
      entity: 'Tool',
      ownerColumn: 'owner_id',
    });
    expect(partyColumn(ts, borrowerCreate)).toBe('borrower_id');
    const c = { ...ts, policies: [...ts.policies, ...grantPolicies(ts, borrowerCreate)] };
    expect(runtimeContract(c).entities.Booking).toMatchObject({
      ownerColumn: 'owner_id',
      ownerFrom: { column: 'tool_id', entity: 'Tool', ownerColumn: 'owner_id' },
    });
    // Without that single link Go Ship cannot tell who owns the new row: it stays a gap.
    const alone = {
      ...ts,
      entities: ts.entities.map((e) =>
        e.name === 'Booking' ? { ...e, fields: e.fields.filter((f) => f.column !== 'tool_id') } : e,
      ),
    };
    expect(partyColumn(alone, borrowerCreate)).toBeNull();
    expect(compileGaps(alone, borrowerCreate)).not.toEqual([]);
  });

  it('per-row fields: differing read fields hold only on Supabase', () => {
    const reads = ['G-ef860b69', 'G-c015904a'].flatMap((id) => grantPolicies(ts, grant(id)));
    expect(readConflicts(on('typescript'), reads)).toEqual(new Set());
    expect(readConflicts(on('laravel'), reads)).toEqual(new Set());
    expect(readConflicts(on('supabase'), reads)).toEqual(new Set(['Member']));
  });

  it('the permission sentence names the person', () => {
    expect(personOf(['Booking.borrowerId'])).toBe('borrower');
    expect(personOf(['Booking.ownerId'])).toBe('owner');
    expect(personOf(['Member.id'])).toBeNull();
    expect(personOf(['OrderItem.order', 'Order.customerId'])).toBeNull();
  });
});
