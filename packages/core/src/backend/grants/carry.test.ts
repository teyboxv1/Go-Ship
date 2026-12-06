import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { barber } from '../test-fixtures';
import { validateContract } from '../validate';
import { statusIn } from './context';
import { confirmed, grant } from './test-grants';

/*
 * Carrying decisions forward (C2-B, correction 1): a confirmation moves to the next revision only
 * when it is trustworthy (a named person, an earlier revision), its grant has the same semantics
 * hash and the structure it relies on is unchanged. Containment and the AI never confirm.
 */

const b = compileSample(barber);
const customer = { kind: 'role' as const, role: 'Customer' };
const ownScope = b.grants.find((g) => g.entity === 'Appointment' && g.scope.kind === 'own')!.scope;
const target = b.grants.find((g) => g.entity === 'Appointment' && g.action === 'create')!;
const prev = (grants: Grant[]): BackendContractContent & { revision: number } => ({
  ...b,
  grants,
  revision: 3,
});
const after = (c: BackendContractContent, previous: BackendContractContent) =>
  validateContract({ ...c, validation: [] }, previous).grants;
const find = (gs: Grant[], id: string) => gs.find((g) => g.id === id)!;

describe('carry-forward of confirmations', () => {
  it('never confirms anything by itself', () => {
    const fresh = after(b, prev(b.grants));
    expect(fresh.filter((g) => g.status === 'confirmed')).toEqual([]);
    for (const g of fresh.filter((x) => x.source.kind === 'containment'))
      expect(g.status).toBe('unresolved');
  });

  it('keeps a trustworthy confirmation of the same meaning in an unchanged structure', () => {
    const got = find(after(b, prev([confirmed(b, target)])), target.id);
    expect(got.status).toBe('confirmed');
    expect(statusIn(b, got)).toBe('confirmed');
  });

  it('drops a confirmation with no named person, or from a later revision', () => {
    expect(find(after(b, prev([confirmed(b, target, ' ')])), target.id).status).toBe('proposed');
    const later = {
      ...confirmed(b, target),
      confirmation: { ...confirmed(b, target).confirmation!, revision: 9 },
    };
    expect(find(after(b, prev([later])), target.id).status).toBe('proposed');
  });

  it('drops it when the structure the grant relies on changed (same names, new meaning)', () => {
    const changed = {
      ...b,
      entities: b.entities.map((e) =>
        e.name === 'Appointment'
          ? { ...e, fields: e.fields.map((f) => (f.name === 'endsAt' ? { ...f, pii: true } : f)) }
          : e,
      ),
    };
    const got = find(after(changed, prev([confirmed(b, target)])), target.id);
    expect(got.status).toBe('proposed');
  });

  it('keeps a decision that is no longer proposed, and reopens it when its tables changed', () => {
    const decision = confirmed(
      b,
      grant({
        principal: customer,
        entity: 'Appointment',
        action: 'update',
        scope: ownScope,
        fields: { kind: 'list', fields: [{ entity: 'Appointment', field: 'startsAt' }] },
      }),
    );
    expect(find(after(b, prev([decision])), decision.id).status).toBe('confirmed');
    const changed = {
      ...b,
      entities: b.entities.map((e) => (e.name === 'Appointment' ? { ...e, table: 'bookings' } : e)),
    };
    const reopened = find(after(changed, prev([decision])), decision.id);
    expect(reopened.status).toBe('unresolved');
    expect(reopened.unresolvedReasons.join(' ')).toMatch(/needs a new confirmation/);
  });

  it('a stored confirmed status without a matching confirmation is not confirmed', () => {
    const forged: Grant = { ...target, status: 'confirmed', confirmation: null };
    expect(statusIn(b, forged)).toBe('proposed');
    const wrongHash: Grant = { ...confirmed(b, target), scope: { kind: 'all' } };
    expect(statusIn(b, wrongHash)).toBe('proposed');
  });
});
