import {
  BackendContractContentSchema,
  BackendContractV1ContentSchema,
  BackendContractV3ContentSchema,
  type BackendContractV3Content,
} from '@go-ship/schemas';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { heldOperations } from '../validate';
import { readContractContent, readStoredContract } from './read-contract';
import { upgradeV1ToV2 } from './v1-to-v2';
import { upgradeV2ToV3 } from './v2-to-v3';
import { upgradeV3ToV4 } from './v3-to-v4';

/*
 * C3-A historical compatibility: every real stored contract (b5.5 on two stacks, three b5.4) and
 * every fixture as C2 stored it (v3) reads as v4 without AI. The upgrade types rules from Go
 * Ship's own structures only: it changes no operation, policy, grant, hold or finding, and the
 * stored row is never rewritten.
 */

const FIX = join(__dirname, '..', '__fixtures__');
const fromV1 = (path: string): BackendContractV3Content =>
  upgradeV2ToV3(
    upgradeV1ToV2(BackendContractV1ContentSchema.parse(JSON.parse(readFileSync(path, 'utf8')))),
  );

/** A fixture as the C2 compiler stored it: v3, no typing. */
function asStoredV3(name: string): BackendContractV3Content {
  const s = [...SAMPLES, ...UNFAMILIAR].find((x) => x.name === name)!;
  const c = compileSample(s);
  const invariants = c.invariants.map(
    ({ kind: _k, spec: _s, typing: _t, critical: _c, drafted: _d, ...v }) => v,
  );
  const unresolved = c.unresolved.filter((d) => !d.id.startsWith('rule-typing-'));
  return BackendContractV3ContentSchema.parse({
    ...c,
    version: 3,
    invariants,
    unresolved,
    compilerVersion: 'c2.d',
  });
}

const CASES: [string, BackendContractV3Content][] = [
  ...readdirSync(join(FIX, 'b5.5'))
    .filter((f) => f.endsWith('.contract.json'))
    .map((f): [string, BackendContractV3Content] => [`b5.5 ${f}`, fromV1(join(FIX, 'b5.5', f))]),
  ...['barber', 'marketplace-sellers', 'practice'].map((n): [string, BackendContractV3Content] => [
    `b5.4 ${n}`,
    fromV1(join(FIX, 'b5.4', `${n}.contract.json`)),
  ]),
  ...['barber', 'travel', 'review', 'workflow', 'grove', 'facility'].map(
    (n): [string, BackendContractV3Content] => [`c2 ${n}`, asStoredV3(n)],
  ),
];

const CORE = [
  'id',
  'source',
  'statement',
  'enforcement',
  'location',
  'verification',
  'testId',
  'status',
  'needsReview',
] as const;

describe.each(CASES)('v3 → v4: %s', (_name, v3) => {
  const before = structuredClone(v3);
  const v4 = upgradeV3ToV4(v3);

  it('is a valid v4 contract and leaves the v3 input untouched', () => {
    expect(BackendContractContentSchema.parse(v4)).toEqual(v4);
    expect(v4.version).toBe(4);
    expect(v3).toEqual(before);
  });

  it("changes nothing but the rules' typing and their decisions", () => {
    const { invariants, unresolved, version, upgradedFrom, ...rest } = v4;
    const { invariants: was, unresolved: open, ...stored } = v3;
    expect({ ...rest, version: 3, upgradedFrom: v3.upgradedFrom }).toEqual({
      ...stored,
      upgradedFrom: v3.upgradedFrom,
    });
    expect(version).toBe(4);
    expect(upgradedFrom).toEqual(
      v3.upgradedFrom ?? { version: 3, compilerVersion: v3.compilerVersion },
    );
    expect(invariants.map((v) => CORE.map((k) => v[k]))).toEqual(
      was.map((v) => CORE.map((k) => v[k])),
    );
    expect(unresolved.filter((d) => !d.id.startsWith('rule-typing-'))).toEqual(open);
  });

  it('holds exactly the operations the stored contract held', () => {
    expect([...heldOperations(v4)].sort()).toEqual(
      [...heldOperations({ ...v4, ...v3, version: 4 } as typeof v4)].sort(),
    );
  });

  it('types only from structure: never a grant link, never a draft basis', () => {
    for (const v of v4.invariants) {
      expect(v.typing).toBeDefined();
      expect(v.typing!.basis).not.toBe('draft');
      expect(v.kind).not.toBe('grant');
      if (v.enforcement === 'rls') expect(v.typing!.state).toBe('unresolved');
      expect(v.spec === undefined).toBe(v.typing!.state === 'unresolved');
    }
  });

  it('gives every unresolved rule a closed decision', () => {
    const open = v4.invariants.filter((v) => v.typing!.state === 'unresolved').map((v) => v.id);
    const decided = v4.unresolved.filter((d) => d.id.startsWith('rule-typing-'));
    expect(decided.map((d) => d.subject)).toEqual(open);
    expect(decided.every((d) => d.default === 'closed')).toBe(true);
  });

  it('reads the same every time, and a stored v4 row as stored', () => {
    expect(readContractContent(v3)).toEqual(v4);
    expect(readContractContent(v4)).toEqual(v4);
    expect(upgradeV3ToV4(structuredClone(before))).toEqual(v4);
    const row = { ...v4, projectId: 'p', revision: 2, basis: 'b', createdAt: 'now' };
    expect(readStoredContract(row)).toEqual(row);
  });
});

describe('v3 → v4: structure typing on the C2 fixtures', () => {
  const kinds = (n: string) =>
    upgradeV3ToV4(asStoredV3(n)).invariants.map(
      (v) => `${v.id}:${v.typing!.state}:${v.kind ?? '-'}`,
    );

  it('types the rules Go Ship compiled, and nothing it did not', () => {
    expect(kinds('barber')).toEqual(['INV-1:typed:exclusion', 'INV-2:unresolved:-']);
    // Grove's "one active pledge" sits on a link column; a link is not the rule.
    expect(kinds('grove')).toEqual([
      'INV-1:unresolved:-',
      'INV-2:typed:check',
      'INV-3:contract:job',
    ]);
    expect(kinds('workflow')).toEqual([
      'INV-1:unresolved:-',
      'INV-2:unresolved:-',
      'INV-3:contract:service',
      'INV-4:unresolved:-',
    ]);
  });
});
