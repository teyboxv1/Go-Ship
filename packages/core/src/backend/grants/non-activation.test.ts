import { backendContent, findToolProfile } from '@go-ship/content';
import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample, packOf } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { grantSemantics } from './semantics';

/*
 * C2-A: grants are data only. C0/C1 containment stays authoritative until the validation and
 * enforcement checkpoints, so nothing Go Ship ships may depend on them: removing every grant,
 * confirming every grant, or adding a wide-open confirmed grant gives the same pack, byte for byte.
 */

const TOOL = findToolProfile('claude-code')!;

const confirmAll = (gs: Grant[]): Grant[] =>
  gs.map((g) => ({
    ...g,
    status: 'confirmed',
    unresolvedReasons: [],
    confirmation: {
      revision: 1,
      semantics: grantSemantics(g),
      context: 'ctx',
      by: 'e',
      at: 't',
      choice: 'yes',
    },
  }));

function wideOpen(c: BackendContractContent): Grant[] {
  return c.entities.flatMap((e) =>
    (['read', 'create', 'update', 'delete'] as const).map((action) => {
      const g: Grant = {
        id: 'G-00000000',
        principal: { kind: 'anonymous' },
        entity: e.name,
        action,
        scope: { kind: 'all' },
        where: [],
        fields: { kind: 'all-allowed' },
        preconditions: [],
        markedCritical: false,
        source: { kind: 'decision', ref: 'test' },
        status: 'confirmed',
        unresolvedReasons: [],
        confirmation: null,
      };
      return {
        ...g,
        confirmation: {
          revision: 1,
          semantics: grantSemantics(g),
          context: 'ctx',
          by: 'e',
          at: 't',
          choice: 'yes',
        },
      };
    }),
  );
}

const files = (c: BackendContractContent) => {
  const p = packOf(c, backendContent, TOOL);
  return { files: p.files, phases: p.phases, blocked: p.blocked };
};

describe('C2-A: grants do not change what Go Ship ships', () => {
  for (const s of [...SAMPLES, ...UNFAMILIAR])
    for (const target of ['supabase', 'typescript'] as const)
      it(`${s.name} (${target})`, () => {
        const c = compileSample(s, target);
        const base = files(c);
        expect(files({ ...c, grants: [] })).toEqual(base);
        expect(files({ ...c, grants: confirmAll(c.grants) })).toEqual(base);
        expect(files({ ...c, grants: [...c.grants, ...wideOpen(c)] })).toEqual(base);
      });
});
