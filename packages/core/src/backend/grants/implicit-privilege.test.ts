import type { BackendContractContent, ContractRole, GrantReport } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { validateContract } from '../validate';
import { grantsFromDraft } from './from-draft';
import { grantReport } from './report';

/*
 * No implicit privilege (C2-B, corrections 4 and 5), by behaviour rather than by grepping code:
 * a role's level ("staff", "admin"), a field's staff-only or personal-data flags absent, and the
 * order of roles change nothing a grant allows. An exact role name is valid whatever it says;
 * a name that is also a fixed token is ambiguous and stays unresolved.
 */

const LEVELS: ContractRole['auth'][] = ['anonymous', 'user', 'staff', 'admin'];

/** The authorization semantics: grants (meaning and status) and the whole report. */
const semantics = (c: BackendContractContent): { grants: string[]; report: GrantReport } => ({
  grants: c.grants.map((g) => JSON.stringify({ ...g, unresolvedReasons: [] })).sort(),
  report: grantReport(c),
});

const revalidate = (c: BackendContractContent) => validateContract({ ...c, validation: [] });

describe('role levels never grant access', () => {
  for (const s of [...SAMPLES, ...UNFAMILIAR])
    it(`${s.name}: every role at every level gives the same grants and report`, () => {
      const c = compileSample(s);
      const base = semantics(revalidate(c));
      for (const level of LEVELS) {
        const relabelled = { ...c, roles: c.roles.map((r) => ({ ...r, auth: level })) };
        expect(semantics(revalidate(relabelled))).toEqual(base);
      }
      const reversed = {
        ...c,
        roles: [...c.roles].reverse().map((r, i) => ({ ...r, auth: LEVELS[i % 4]! })),
      };
      expect(semantics(revalidate(reversed)).grants).toEqual(base.grants);
    });
});

describe('a missing flag never widens access', () => {
  it('clearing every personal-data and staff-only flag never makes a grant non-critical or wider', () => {
    for (const s of SAMPLES) {
      const c = compileSample(s);
      const cleared = {
        ...c,
        entities: c.entities.map((e) => ({
          ...e,
          fields: e.fields.map((f) => ({ ...f, pii: false, staffOnly: false })),
        })),
      };
      const before = grantReport(c);
      const after = grantReport(cleared);
      for (const a of after.grants) {
        const was = before.grants.find((x) => x.id === a.id);
        if (was?.critical && a.criticalBecause.some((x) => /belong to|private|cannot know/.test(x)))
          expect(a.critical).toBe(true);
      }
      // Every-row reads for anyone stay critical without any flag.
      for (const g of cleared.grants.filter(
        (x) => x.principal.kind === 'anonymous' && x.scope.kind === 'all',
      ))
        expect(after.grants.find((a) => a.id === g.id)!.critical).toBe(true);
    }
  });
});

describe('exact role names are valid whatever they say', () => {
  const c = compileSample(SAMPLES[0]!);
  const ctx = (names: string[]) => ({
    entities: c.entities,
    roles: names.map((name) => ({ name, from: name, auth: 'user' as const })),
    stateMachines: c.stateMachines,
  });
  const line = (role: string) => ({
    role,
    entity: 'Barber',
    actions: 'read',
    scope: 'all' as const,
    via: '',
    fields: '',
    where: '',
    reason: 'r',
    critical: false,
  });

  it('maps admin-, staff- and guest-like names exactly, and nothing else', () => {
    for (const name of ['Admin', 'Staff', 'Guest', 'Superuser', 'Owner']) {
      const [g] = grantsFromDraft(ctx([name]), [line(name)]).grants;
      expect(g!.principal).toEqual({ kind: 'role', role: name });
      expect(g!.status).toBe('proposed');
      expect(grantsFromDraft(ctx([name]), [line(name.toLowerCase())]).grants[0]!.status).toBe(
        'unresolved',
      );
    }
  });

  it('keeps a role named like a fixed token ambiguous', () => {
    for (const token of ['anyone', 'signed-in']) {
      const [g] = grantsFromDraft(ctx([token]), [line(token)]).grants;
      expect(g!.status).toBe('unresolved');
      expect(g!.unresolvedReasons.join(' ')).toMatch(/assumes neither/);
    }
  });
});
