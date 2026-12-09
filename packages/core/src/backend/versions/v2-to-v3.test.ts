import {
  BackendContractV3ContentSchema as BackendContractContentSchema,
  BackendContractSchema,
  BackendContractV1ContentSchema,
  type BackendContractV2Content,
} from '@go-ship/schemas';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { grantsFromPolicies } from '../grants';
import { readContractContent, readStoredContract } from './read-contract';
import { upgradeV1ToV2 } from './v1-to-v2';
import { upgradeV2ToV3 } from './v2-to-v3';
import { upgradeV3ToV4 } from './v3-to-v4';

/*
 * C2-A historical compatibility: every real stored contract (b5.5 on two stacks, three b5.4)
 * reads as v3 without AI. The upgrade only adds proposals with explicit provenance; it changes
 * nothing else, never confirms, and leaves the stored row as it was.
 */

const FIX = join(__dirname, '..', '__fixtures__');
const v2Of = (path: string): BackendContractV2Content =>
  upgradeV1ToV2(BackendContractV1ContentSchema.parse(JSON.parse(readFileSync(path, 'utf8'))));

const CASES: [string, BackendContractV2Content][] = [
  ...readdirSync(join(FIX, 'b5.5'))
    .filter((f) => f.endsWith('.contract.json'))
    .map((f): [string, BackendContractV2Content] => [`b5.5 ${f}`, v2Of(join(FIX, 'b5.5', f))]),
  ...['barber', 'marketplace-sellers', 'practice'].map((n): [string, BackendContractV2Content] => [
    `b5.4 ${n}`,
    v2Of(join(FIX, 'b5.4', `${n}.contract.json`)),
  ]),
];

describe.each(CASES)('v2 → v3: %s', (name, v2) => {
  const before = structuredClone(v2);
  const v3 = upgradeV2ToV3(v2);

  it('is a valid v3 contract and leaves the v2 input untouched', () => {
    expect(BackendContractContentSchema.parse(v3)).toEqual(v3);
    expect(v3.version).toBe(3);
    expect(v2).toEqual(before);
  });

  it('adds only grants; everything else is the v2 contract as it was', () => {
    const { grants, version, ...rest } = v3;
    expect(version).toBe(3);
    expect(grants).toEqual(grantsFromPolicies(v2));
    expect({ ...rest, version: 2 }).toEqual(v2);
  });

  it('keeps the version the row was first stored as', () => {
    expect(v3.upgradedFrom).toEqual({ version: 1, compilerVersion: before.compilerVersion });
  });

  it('proposes every grant from a policy, and confirms none', () => {
    // No policy (default deny) means no grant: the upgrade never invents access.
    expect(v3.grants.length > 0).toBe(v2.policies.length > 0);
    expect(v3.grants.length).toBeLessThanOrEqual(v2.policies.length);
    for (const g of v3.grants) {
      expect(g.source.kind).toBe('policy');
      expect(g.confirmation).toBeNull();
      expect(g.status).not.toBe('confirmed');
    }
    // b5.4 policies are the pre-containment ones: none of them may even be proposed.
    if (name.startsWith('b5.4'))
      expect(v3.grants.every((g) => g.status === 'unresolved')).toBe(true);
  });

  it('reads the same every time, through the composed reader', () => {
    // C3-A: the composed reader continues to v4 (typing only, v3-to-v4.test.ts).
    expect(readContractContent(v2)).toEqual(upgradeV3ToV4(v3));
    expect(readContractContent(v3)).toEqual(upgradeV3ToV4(v3));
    expect(upgradeV2ToV3(structuredClone(before))).toEqual(v3);
  });
});

describe('v2 → v3: stored rows', () => {
  it('reads a stored v2 row (as v4) with its row fields, and an unmarked v2 row as from v2', () => {
    const plain = structuredClone(CASES[0]![1]);
    delete plain.upgradedFrom; // as C1 stored a row it compiled itself
    const row = { ...plain, projectId: 'p', revision: 4, basis: 'b', createdAt: 'now' };
    const before = structuredClone(row);
    const got = readStoredContract(row);
    expect(BackendContractSchema.parse(got)).toEqual(got);
    expect(got).toMatchObject({
      version: 4,
      projectId: 'p',
      revision: 4,
      basis: 'b',
      createdAt: 'now',
    });
    expect(got.upgradedFrom).toEqual({ version: 2, compilerVersion: plain.compilerVersion });
    expect(row).toEqual(before);
  });

  it('keeps a stored v3 row as stored, confirmations included (typed on read, never rewritten)', () => {
    const v3 = upgradeV2ToV3(CASES[0]![1]);
    const row = { ...v3, projectId: 'p', revision: 5, basis: 'b', createdAt: 'now' };
    const before = structuredClone(row);
    const meta = { projectId: 'p', revision: 5, basis: 'b', createdAt: 'now' };
    expect(readStoredContract(row)).toEqual({ ...upgradeV3ToV4(v3), ...meta });
    expect(row).toEqual(before);
  });
});
