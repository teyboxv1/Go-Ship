import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { barber, marketplace, perfume } from '../test-fixtures';
import { criticalBecause } from './critical';
import { assessed, findingsFor, grant } from './test-grants';

/* C2-B `grant-path`: own paths end at the signed-in user, member paths at the tenant table. */

const m = compileSample(marketplace);
const b = compileSample(barber);
const p = compileSample(perfume);
const seller = { kind: 'role' as const, role: 'Seller' };

describe('grant-path: own paths end at the signed-in user', () => {
  it('accepts the owner column and ownership through a parent', () => {
    for (const g of p.grants.filter((x) => x.scope.kind === 'own'))
      expect(findingsFor(p, g).filter((f) => f.check === 'grant-path')).toEqual([]);
  });

  it('refuses a path that ends at a uuid nobody declared a user id, or at a non-user table', () => {
    const toListing = grant({
      principal: { kind: 'role', role: 'Buyer' },
      entity: 'Offer',
      action: 'read',
      scope: { kind: 'own', path: [{ entity: 'Offer', field: 'listing' }] },
    });
    expect(findingsFor(m, toListing).find((f) => f.check === 'grant-path')?.message).toMatch(
      /links to Listing, which is not a user/,
    );
    const viaStore = grant({
      principal: seller,
      entity: 'Offer',
      action: 'read',
      scope: {
        kind: 'own',
        path: [
          { entity: 'Offer', field: 'listing' },
          { entity: 'Listing', field: 'storeId' },
        ],
      },
    });
    expect(findingsFor(m, viaStore).find((f) => f.check === 'grant-path')?.status).toBe('failed');
    const signedOut = grant({
      principal: { kind: 'anonymous' },
      entity: 'Offer',
      action: 'read',
      scope: m.grants.find((g) => g.scope.kind === 'own')!.scope,
    });
    expect(findingsFor(m, signedOut).find((f) => f.check === 'grant-path')?.message).toMatch(
      /signed-out visitor owns no rows/,
    );
  });

  it('refuses a uuid column the contract never declared a user id, whatever its name', () => {
    const offer = m.entities.find((e) => e.name === 'Offer')!;
    const approver = {
      ...offer.fields[0]!,
      name: 'approverId',
      column: 'approver_id',
      type: 'uuid' as const,
    };
    const c: BackendContractContent = {
      ...m,
      entities: m.entities.map((e) =>
        e === offer ? { ...e, fields: [...e.fields, approver] } : e,
      ),
    };
    const g = grant({
      principal: { kind: 'role', role: 'Buyer' },
      entity: 'Offer',
      action: 'read',
      scope: { kind: 'own', path: [{ entity: 'Offer', field: 'approverId' }] },
    });
    const f = findingsFor(c, g).find((x) => x.check === 'grant-path');
    expect(f?.status).toBe('failed');
    expect(f?.message).toMatch(/not a column the contract says holds a user's id/);
  });

  it('accepts a path to the user through another owned row, and flags it as cross-owner', () => {
    const viaAddress = grant({
      principal: { kind: 'role', role: 'Shopper' },
      entity: 'Order',
      action: 'read',
      scope: {
        kind: 'own',
        path: [
          { entity: 'Order', field: 'address' },
          { entity: 'Address', field: 'id' },
        ],
      },
    });
    expect(findingsFor(p, viaAddress).filter((f) => f.check === 'grant-path')).toEqual([]);
    expect(criticalBecause(p, viaAddress).join(' ')).toMatch(
      /through a user other than their owner/,
    );
    const own = p.grants.find((g) => g.entity === 'Order' && g.scope.kind === 'own')!;
    expect(criticalBecause(p, own).join(' ')).not.toMatch(/other than their owner/);
  });
});

describe('grant-path: member paths end at the tenant table', () => {
  const offerToStore = [
    { entity: 'Offer', field: 'listing' },
    { entity: 'Listing', field: 'storeId' },
  ];

  it('accepts the link chain to the tenant', () => {
    const g = grant({
      principal: seller,
      entity: 'Offer',
      action: 'read',
      scope: { kind: 'member', path: offerToStore, tenant: 'Store' },
    });
    expect(findingsFor(m, g).filter((f) => f.check === 'grant-path')).toEqual([]);
    expect(assessed(m, g).enforceable).toBe(true);
  });

  it('refuses a path that stops short of the tenant, or names another table as the tenant', () => {
    const short = grant({
      principal: seller,
      entity: 'Offer',
      action: 'read',
      scope: { kind: 'member', path: offerToStore.slice(0, 1), tenant: 'Store' },
    });
    expect(findingsFor(m, short).find((f) => f.check === 'grant-path')?.message).toMatch(
      /does not link to Store/,
    );
    const wrong = grant({
      principal: seller,
      entity: 'Offer',
      action: 'read',
      scope: { kind: 'member', path: offerToStore.slice(0, 1), tenant: 'Listing' },
    });
    expect(findingsFor(m, wrong).find((f) => f.check === 'grant-path')?.message).toMatch(
      /tenant table is Store/,
    );
    const none = grant({
      principal: { kind: 'role', role: 'Customer' },
      entity: 'Appointment',
      action: 'read',
      scope: { kind: 'member', path: [], tenant: 'Barber' },
    });
    expect(findingsFor(b, none).find((f) => f.check === 'grant-path')?.message).toMatch(
      /no single tenant table/,
    );
  });

  it('keeps a membership role checked and unenforceable: tenant_members has no role', () => {
    const unknown = grant({
      principal: seller,
      entity: 'Offer',
      action: 'read',
      scope: { kind: 'member', path: offerToStore, tenant: 'Store', memberRole: 'Owner' },
    });
    expect(findingsFor(m, unknown).find((f) => f.check === 'grant-path')?.message).toMatch(
      /Owner is not a role of this app/,
    );
    const known = grant({
      principal: seller,
      entity: 'Offer',
      action: 'read',
      scope: { kind: 'member', path: offerToStore, tenant: 'Store', memberRole: 'Seller' },
    });
    const a = assessed(m, known);
    expect(a.enforceable).toBe(false);
    expect(a.gaps.join(' ')).toMatch(/Membership roles are not stored/);
  });
});
