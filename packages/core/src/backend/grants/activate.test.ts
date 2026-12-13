import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileRpcs } from '../compile';
import { writeColumns } from '../compile/grant-columns';
import { accessSql } from '../compile/rls';
import { compiledModel } from '../migrate/versions';
import { runtimeContract } from '../stacks/typescript/runtime-contract';
import { compileSample } from '../test-compile';
import { perfume as storedPerfume, SAMPLES } from '../test-fixtures';
import { typedSample } from '../test-fixtures-typed';
import {
  barberGrants,
  marketplaceGrants,
  perfumeGrants,
  reviewGrants,
  withConfirmedGrants,
  type GrantFixture,
} from '../test-fixtures-grants';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { heldOperations, validateContract } from '../validate';
import { grantSemantics } from './semantics';

// C3-C1: the stock rule is typed, so placeOrder is live (an untyped draft holds it).
const perfume = typedSample(storedPerfume);

/*
 * C2-C staged activation: only confirmed, trusted, enforceable grants decide access, operation
 * by operation; everything else keeps its C0/C1 containment, and nothing is activated by itself.
 */

const active = (fx: GrantFixture, target: 'supabase' | 'typescript' = 'supabase') =>
  withConfirmedGrants(fx, compileSample(fx.sample, target));
const enforced = (c: BackendContractContent) =>
  c.validation.filter((f) => f.code === 'grant-enforced').map((f) => f.subject);
const fromGrants = (c: BackendContractContent) => c.policies.filter((p) => p.grant);
const policySql = (c: BackendContractContent, name: string) =>
  accessSql(c)
    .split('\n\n')
    .find((s) => s.includes(`create policy "${name}"`)) ?? '';

describe('nothing activates by itself', () => {
  it('no sample or unfamiliar fixture compiles a grant policy from proposals alone', () => {
    for (const s of [...SAMPLES, ...UNFAMILIAR]) {
      const c = compileSample(s);
      expect(fromGrants(c)).toEqual([]);
      expect(enforced(c)).toEqual([]);
      expect(compiledModel(c)).toBe(2);
      // Validating again (a recompile of the stored revision) changes nothing.
      expect(validateContract(c).policies).toEqual(c.policies);
    }
  });

  it('a confirmation without a named person, or for another meaning, activates nothing', () => {
    // A contract never activated before: tampered confirmations leave it at C0.
    const c = { ...active(barberGrants), grantActivated: undefined };
    const base = compileSample(barberGrants.sample);
    const tamper = (f: (g: Grant) => Grant) =>
      validateContract({ ...base, grants: c.grants.map((g) => (g.confirmation ? f(g) : g)) });
    const nobody = tamper((g) => ({ ...g, confirmation: { ...g.confirmation!, by: ' ' } }));
    expect(fromGrants(nobody)).toEqual([]);
    expect([...heldOperations(nobody)]).toEqual(['confirmAppointment']);
    // Once activated (the stored revision), the same tampering holds them all instead (C2-C).
    const after = validateContract({ ...base, grants: nobody.grants }, null, [
      active(barberGrants),
    ]);
    expect([...heldOperations(after)].sort()).toEqual([
      'confirmAppointment',
      'createAppointment',
      'listBarbers',
    ]);
    const other = tamper((g) => ({
      ...g,
      confirmation: { ...g.confirmation!, semantics: grantSemantics({ ...g, action: 'delete' }) },
    }));
    expect(fromGrants(other)).toEqual([]);
  });
});

describe('barber: confirmed grants decide, with trusted roles', () => {
  const c = active(barberGrants);

  it('lifts the hold on confirmAppointment and records contract model 3', () => {
    expect([...heldOperations(c)]).toEqual([]);
    expect(enforced(c).sort()).toEqual(['confirmAppointment', 'createAppointment', 'listBarbers']);
    expect(compiledModel(c)).toBe(3);
  });

  it('checks every named role in user_roles, even on own rows; anyone means anon and signed-in', () => {
    expect(policySql(c, 'appointments_update_authenticated')).toContain(
      `public.has_role('Barber')`,
    );
    expect(policySql(c, 'appointments_create_authenticated')).toContain(
      `public.has_role('Customer')`,
    );
    expect(runtimeContract(c).roles).toEqual({
      Customer: 'granted',
      Barber: 'granted',
      '@signed-in': 'signed-in',
    });
    expect(policySql(c, 'barbers_read_anon')).toContain('using (true)');
    expect(policySql(c, 'barbers_read_authenticated')).toContain('true');
  });

  it('a role named like an admin changes nothing but the name', () => {
    const renamed = withConfirmedGrants(
      {
        ...barberGrants,
        decide: (x) =>
          barberGrants
            .decide(x)
            .map((g) =>
              g.principal.kind === 'role' && g.principal.role === 'Barber'
                ? { ...g, principal: { kind: 'role' as const, role: 'Admin' } }
                : g,
            ),
      },
      compileSample(barberGrants.sample),
    );
    // "Admin" is not an app role here: the grant is unresolved, nothing new is granted.
    expect(fromGrants(renamed).some((p) => p.role === 'Admin')).toBe(false);
    expect([...heldOperations(renamed)]).toEqual(['confirmAppointment']);
  });
});

describe('fields and conditions', () => {
  it('hides fields outside every read grant, on Supabase and in the runtime contract', () => {
    const c = active(perfumeGrants);
    expect(enforced(c)).toContain('getMyProfile');
    expect(accessSql(c)).toMatch(
      /grant select \("id", "full_name"(, "created_at", "updated_at")?\) on public\."customers" to anon, authenticated;/,
    );
    const cols = runtimeContract(c).entities.Customer!.columns;
    expect(cols.filter((x) => x.staffOnly).map((x) => x.column)).toEqual(['email', 'mobile']);
    // The C0 baseline returned them.
    expect(accessSql(compileSample(perfume))).not.toContain('grant select ("id", "full_name")');
  });

  it('narrows the grant-level write surface to the grant fields (C0 allowed every caller-settable column)', () => {
    const c = active(marketplaceGrants);
    const offers = (x: typeof c) => x.entities.find((e) => e.table === 'offers')!;
    expect(writeColumns(c, offers(c), 'create')).toEqual(['listing_id', 'amount']);
    const c0 = compileSample(marketplaceGrants.sample);
    expect(writeColumns(c0, offers(c0), 'create')).toEqual(['listing_id', 'amount', 'note']);
    // R-D: makeOffer is held, so neither state grants a direct insert into offers at all.
    for (const x of [c, c0])
      expect(accessSql(x)).not.toMatch(/grant insert \([^)]*\) on public\."offers"/);
  });

  it('checks each nested row of a transactional create against its grants', () => {
    const c = active(perfumeGrants);
    expect(enforced(c)).toContain('placeOrder');
    const rpc = compileRpcs(c).find((r) => r.operation === 'placeOrder')!.sql;
    for (const table of ['order_items', 'addresses'])
      expect(rpc).toMatch(
        new RegExp(`select 1 from public\\."?${table}"? n where n\\.id = x\\.id`),
      );
    const before = compileRpcs(compileSample(perfume)).find((r) => r.operation === 'placeOrder')!;
    expect(before.sql).not.toContain('is outside what you may add');
  });
});

describe('what stays held', () => {
  it('assignReviewer: both grants confirmed, still held for its secondary write', () => {
    const c = active(reviewGrants);
    expect(heldOperations(c).has('assignReviewer')).toBe(true);
    // C2 remediation: decideManuscript's rule R2 (two accept reviews) is not enforced: held.
    expect(enforced(c)).toEqual([]);
    expect(heldOperations(c).has('decideManuscript')).toBe(true);
    expect(fromGrants(c).some((p) => p.entity === 'Assignment')).toBe(false);
  });

  it('a membership role inside the tenant stays unenforceable: C0 keeps deciding', () => {
    const c = withConfirmedGrants(
      {
        ...marketplaceGrants,
        decide: (x) =>
          marketplaceGrants
            .decide(x)
            .map((g) =>
              g.scope.kind === 'member' && g.entity === 'Listing' && g.action === 'read'
                ? { ...g, scope: { ...g.scope, memberRole: 'Seller' } }
                : g,
            ),
      },
      compileSample(marketplaceGrants.sample),
    );
    expect(enforced(c)).not.toContain('listStoreListings');
    expect(c.policies.some((p) => p.entity === 'Listing' && p.action === 'read' && !p.grant)).toBe(
      true,
    );
  });
});
