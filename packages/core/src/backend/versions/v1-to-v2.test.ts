import {
  BackendContractV1ContentSchema,
  BackendContractV2ContentSchema,
  type BackendContractV1Content,
} from '@go-ship/schemas';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ownerPathText, refColumn } from './field-refs';
import { inferEffect } from './legacy-effect';
import { readContractContent, readStoredContract } from './read-contract';
import { upgradeV1ToV2 } from './v1-to-v2';
import { upgradeV2ToV3 } from './v2-to-v3';
import { upgradeV3ToV4 } from './v3-to-v4';

/*
 * C1: every real v1 contract — the b5.5 output of every sample on two stacks, and three b5.4
 * contracts — reads as v2, losslessly, without AI.
 */

const FIX = join(__dirname, '..', '__fixtures__');
const v1Of = (path: string) =>
  BackendContractV1ContentSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
const b54 = (name: string) => v1Of(join(FIX, 'b5.4', `${name}.contract.json`));

/** What the b5.5 compiler did with a command: insert unless it moved its own status (name rule). */
const LEGACY_CREATE = /^(create|add|place|book|make|submit|register|start|request|reserve)/i;
const b55Action = (c: BackendContractV1Content, id: string) => {
  const moves = c.stateMachines.some(
    (m) =>
      m.entity === c.operations.find((o) => o.id === id)!.entities[0] &&
      m.transitions.some((t) => t.operation === id),
  );
  return moves ? 'transition' : LEGACY_CREATE.test(id) ? 'create' : 'update';
};

const CASES: [string, BackendContractV1Content][] = [
  ...readdirSync(join(FIX, 'b5.5'))
    .filter((f) => f.endsWith('.contract.json'))
    .map((f): [string, BackendContractV1Content] => [`b5.5 ${f}`, v1Of(join(FIX, 'b5.5', f))]),
  ...['barber', 'marketplace-sellers', 'practice'].map((n): [string, BackendContractV1Content] => [
    `b5.4 ${n}`,
    b54(n),
  ]),
];

describe.each(CASES)('v1 → v2: %s', (_name, v1) => {
  const before = structuredClone(v1);
  const v2 = upgradeV1ToV2(v1);

  it('is a valid v2 contract, marked as upgraded, and leaves the v1 input untouched', () => {
    expect(BackendContractV2ContentSchema.parse(v2)).toEqual(v2);
    expect(v2.upgradedFrom).toEqual({ version: 1, compilerVersion: v1.compilerVersion });
    expect(v1).toEqual(before);
  });

  it('turns every owner path and unique key into references that give the v1 text back', () => {
    expect(v2.unresolved).toEqual([]);
    for (const [i, e] of v2.entities.entries()) {
      expect(ownerPathText(v1.entities, e.owner.path)).toBe(v1.entities[i]!.owner.path);
      expect(e.uniques.map((g) => g.map((r) => refColumn(v1.entities, r)))).toEqual(
        v1.entities[i]!.uniques,
      );
    }
  });

  it('keeps everything else as it was', () => {
    const strip = (c: BackendContractV1Content) => ({
      ...Object.fromEntries(
        Object.entries(c).filter(([k]) => !['unresolved', 'upgradedFrom', 'draftRef'].includes(k)),
      ),
      version: 0,
      validation: [],
      entities: c.entities.map((e) => ({ ...e, owner: e.owner.via, uniques: [] })),
      operations: c.operations.map((o) => o.id),
    });
    expect(strip(v2 as unknown as BackendContractV1Content)).toEqual(strip(v1));
    expect(v2.validation.slice(0, v1.validation.length)).toEqual(v1.validation);
    for (const [i, op] of v2.operations.entries()) {
      const { effect, effectSource, target, preconditions, ...rest } = op;
      expect(rest).toEqual(v1.operations[i]);
      expect(target).toEqual({ entity: op.entities[0] });
      expect(preconditions).toEqual([]);
      expect(effect).toBeTruthy();
      expect(effectSource).toBeTruthy();
    }
  });

  it('gives each operation the effect the b5.5 compiler acted on, and says how it knows', () => {
    for (const op of v2.operations) {
      if (op.kind === 'query') {
        expect(op).toMatchObject({ effect: 'read', effectSource: 'structural' });
        continue;
      }
      const legacy = b55Action(v1, op.id);
      if (op.effectSource === 'structural' && op.effect !== legacy)
        expect(op.effect).toBe('create'); // nested writes: structure wins, and it is reported
      else expect(op.effect).toBe(legacy);
      expect(op.effect).toBe(
        inferEffect(
          v1,
          v1.operations.find((o) => o.id === op.id)!,
        ).effect,
      );
      const flagged = v2.validation.some(
        (f) =>
          f.code === 'effect-legacy-inferred' && f.subject === op.id && f.status === 'judgment',
      );
      expect(flagged).toBe(op.effectSource === 'legacy-inferred');
      if (op.effect !== legacy)
        expect(
          v2.validation.some((f) => f.code === 'effect-differs-from-legacy' && f.subject === op.id),
        ).toBe(true);
    }
  });

  it('reads the same through the composed reader (v1 → v2 → v3 → v4), and v2 the same way', () => {
    expect(readContractContent(v1)).toEqual(upgradeV3ToV4(upgradeV2ToV3(v2)));
    expect(readContractContent(v2)).toEqual(upgradeV3ToV4(upgradeV2ToV3(v2)));
  });
});

describe('v1 → v2: the real b5.4 operations', () => {
  const effects = (n: string) =>
    Object.fromEntries(
      upgradeV1ToV2(b54(n)).operations.map((o) => [o.id, [o.effect, o.effectSource]]),
    );

  it('reads queries, moves and name-guessed writes as such', () => {
    expect(effects('barber')).toEqual({
      listBarbers: ['read', 'structural'],
      createAppointment: ['create', 'legacy-inferred'],
      confirmAppointment: ['transition', 'structural'],
    });
    expect(effects('marketplace-sellers')).toMatchObject({
      makeOffer: ['create', 'legacy-inferred'],
      updateListing: ['update', 'legacy-inferred'],
      markSold: ['transition', 'structural'],
    });
    expect(effects('practice')).toMatchObject({
      editService: ['update', 'legacy-inferred'],
      addNote: ['create', 'legacy-inferred'],
    });
  });

  it('turns an ownership through a parent into the link column and the parent id', () => {
    const v2 = upgradeV1ToV2(b54('practice'));
    expect(v2.entities.find((e) => e.name === 'Payment')!.owner).toEqual({
      via: 'relation',
      path: [
        { entity: 'Payment', field: 'booking' },
        { entity: 'Booking', field: 'id' },
      ],
    });
  });
});

describe('v1 → v2: what does not resolve', () => {
  it('becomes a closed decision quoting the stored text, never a guess', () => {
    const v1 = b54('practice');
    const broken = structuredClone(v1);
    broken.entities[0]!.owner = { via: 'self', path: `${broken.entities[0]!.table}.nobody_id` };
    broken.entities[0]!.uniques = [['missing_col']];
    const v2 = upgradeV1ToV2(broken);
    expect(v2.entities[0]!.owner.path).toEqual([]);
    expect(v2.entities[0]!.uniques).toEqual([]);
    expect(v2.unresolved).toEqual([
      expect.objectContaining({ id: `owner:${v1.entities[0]!.name}`, default: 'closed' }),
      expect.objectContaining({
        id: `unique:${v1.entities[0]!.name}(missing_col)`,
        default: 'closed',
      }),
    ]);
    expect(v2.unresolved[0]!.question).toContain('nobody_id');
  });

  it('refuses a version it does not know', () => {
    expect(() => readContractContent({ version: 9 })).toThrow(/Unknown Backend Contract version/);
    expect(() => readStoredContract({})).toThrow(/Unknown Backend Contract version/);
  });

  it('keeps the stored row fields when reading a stored v1 row', () => {
    const row = { ...b54('barber'), projectId: 'p', revision: 3, basis: 'b', createdAt: 'now' };
    expect(readStoredContract(row)).toMatchObject({
      version: 4,
      upgradedFrom: { version: 1 },
      projectId: 'p',
      revision: 3,
      basis: 'b',
    });
  });
});
