import { backendContent, findToolProfile } from '@go-ship/content';
import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { buildBackendPack } from './pack';
import { MIGRATION_UNSUPPORTED } from './stacks/migration';
import { structureDelta } from './structure-delta';
import { compileSample } from './test-compile';
import { barber } from './test-fixtures';
import { upgradeContract } from './upgrade';

/*
 * C1 checkpoint C replaces the checkpoint B guard (`upgrade-structure-held`): a compiler upgrade
 * that changes the structure is no longer held as a whole. The pack ships the delta when Go Ship
 * can migrate the change, and is blocked (one failed finding per change) when it cannot.
 */

const c = compileSample(barber);
const older = (x: BackendContractContent): BackendContractContent => ({
  ...x,
  compilerVersion: 'b5.5',
});
const withField = (
  x: BackendContractContent,
  change: (f: BackendContractContent['entities'][number]['fields'][number]) => object,
) => ({
  ...x,
  entities: x.entities.map((e) =>
    e.name === 'Appointment'
      ? { ...e, fields: e.fields.map((f) => (f.name === 'startsAt' ? { ...f, ...change(f) } : f)) }
      : e,
  ),
});
const pack = (next: BackendContractContent) =>
  buildBackendPack({
    contract: next,
    content: backendContent,
    tool: findToolProfile('claude-code')!,
    projectName: 'Guard',
    revision: 4,
    previous: [{ ...older(c), revision: 3 }],
  });

describe('checkpoint C: structure changes become deltas or blocked findings', () => {
  it('the upgrade itself is never held for its structure any more', () => {
    const next = withField(c, (f) => ({ nullable: !f.nullable }));
    expect(structureDelta(c, next)).toHaveLength(2);
    const { content } = upgradeContract(older(c), 3, next);
    expect(content.validation.some((f) => f.code === 'upgrade-structure-held')).toBe(false);
  });

  it('a supported change (required → optional) ships the delta r3 → r4', () => {
    const next = withField(c, () => ({ nullable: true }));
    const p = pack(next);
    expect(p.blocked).toEqual([]);
    const delta = p.files.find(
      (f) => f.path === 'supabase/migrations/20000101000040_goship_r4.sql',
    );
    expect(delta?.content).toContain('alter column "starts_at" drop not null');
  });

  it('an unsupported change (type) blocks the pack with a precise finding', () => {
    const next = withField(c, () => ({ type: 'text' }));
    const p = pack(next);
    const f = p.blocked.find((x) => x.code === MIGRATION_UNSUPPORTED);
    expect(f).toMatchObject({ status: 'failed', subject: 'r4' });
    expect(f!.message).toContain(
      'r3 → r4: appointments.starts_at: type changes from timestamp with time zone to text',
    );
    expect(p.files.map((x) => x.path)).toEqual(['docs/backend-contract.md']);
  });
});
