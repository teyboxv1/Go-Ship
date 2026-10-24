import { describe, expect, it } from 'vitest';
import type { Blueprint } from '@go-ship/schemas';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { sequentialIds } from '../shared/deps';
import { applyStructureOps } from './apply-structure-op';
import { featureBasis, mergeStructure, needsStructure } from './merge-structure';

const feat = (id: string, status: 'confirmed' | 'rejected' = 'confirmed') => ({
  id,
  text: `Feature ${id}`,
  source: 'user' as const,
  status,
});

const base = (): Blueprint =>
  emptyBlueprint({ coreFeatures: [feat('f1'), feat('f2'), feat('f3'), feat('fx', 'rejected')] });

describe('mergeStructure', () => {
  it('creates proposed modules and journeys and records the feature basis', () => {
    const bp = base();
    expect(needsStructure(bp)).toBe(true);
    const { blueprint, changedIds } = mergeStructure(
      bp,
      {
        modules: [
          { name: 'Ordering', featureIds: ['f1', 'f2', 'fx', 'nope'] },
          { name: 'Empty', featureIds: [] },
        ],
        journeys: [{ role: 'Customer', steps: ['Menu', 'Cart'] }],
      },
      sequentialIds(),
    );
    expect(blueprint.modules).toEqual([
      expect.objectContaining({
        name: 'Ordering',
        status: 'unconfirmed',
        featureIds: ['f1', 'f2'],
      }),
    ]);
    expect(blueprint.journeys[0]!.steps.map((s) => s.label)).toEqual(['Menu', 'Cart']);
    expect(blueprint.structureBasis).toBe(featureBasis(bp));
    expect(needsStructure(blueprint)).toBe(false);
    expect(changedIds).toHaveLength(4); // 1 module + 1 journey + 2 steps
  });

  it('preserves confirmed modules/journeys and only adds new features to them', () => {
    const bp: Blueprint = {
      ...base(),
      modules: [
        {
          id: 'm1',
          name: 'Ordering',
          source: 'user',
          status: 'confirmed',
          featureIds: ['f1', 'gone'],
        },
        {
          id: 'm2',
          name: 'Old guess',
          source: 'inferred',
          status: 'unconfirmed',
          featureIds: ['f2'],
        },
      ],
      journeys: [{ id: 'j1', role: 'Customer', source: 'user', status: 'confirmed', steps: [] }],
    };
    const { blueprint } = mergeStructure(
      bp,
      {
        modules: [
          { name: 'ordering', featureIds: ['f1', 'f3'] },
          { name: 'Loyalty', featureIds: ['f2'] },
        ],
        journeys: [
          { role: 'Customer', steps: ['A'] },
          { role: 'Owner', steps: ['B'] },
        ],
      },
      sequentialIds(),
    );
    expect(blueprint.modules.map((m) => [m.name, m.featureIds])).toEqual([
      ['Ordering', ['f1', 'f3']],
      ['Loyalty', ['f2']],
    ]);
    expect(blueprint.journeys.map((j) => j.role)).toEqual(['Customer', 'Owner']);
    expect(blueprint.journeys[0]!.steps).toEqual([]); // confirmed journey untouched
  });
});

describe('applyStructureOps', () => {
  const withStructure = (): Blueprint => ({
    ...base(),
    modules: [
      { id: 'm1', name: 'A', source: 'inferred', status: 'unconfirmed', featureIds: ['f1'] },
      { id: 'm2', name: 'B', source: 'inferred', status: 'unconfirmed', featureIds: [] },
    ],
    journeys: [
      {
        id: 'j1',
        role: 'Customer',
        source: 'inferred',
        status: 'unconfirmed',
        steps: [
          { id: 's1', label: 'One', source: 'inferred', status: 'unconfirmed' },
          { id: 's2', label: 'Two', source: 'inferred', status: 'unconfirmed' },
        ],
      },
    ],
  });

  it('moves a feature between modules and confirms the target module', () => {
    const { blueprint } = applyStructureOps(
      withStructure(),
      [{ op: 'feature.assign', featureId: 'f1', moduleId: 'm2' }],
      sequentialIds(),
    );
    expect(blueprint.modules.map((m) => [m.id, m.featureIds, m.status])).toEqual([
      ['m1', [], 'unconfirmed'],
      ['m2', ['f1'], 'confirmed'],
    ]);
  });

  it('edits, adds and reorders steps; any edit makes the journey confirmed', () => {
    const { blueprint } = applyStructureOps(
      withStructure(),
      [
        { op: 'step.edit', journeyId: 'j1', stepId: 's1', label: 'Uno' },
        { op: 'step.add', journeyId: 'j1', label: 'Mid', afterStepId: 's1' },
        { op: 'step.move', journeyId: 'j1', stepId: 's2', delta: -2 },
      ],
      sequentialIds(),
    );
    const j = blueprint.journeys[0]!;
    expect(j.status).toBe('confirmed');
    expect(j.steps.map((s) => s.label)).toEqual(['Two', 'Uno', 'Mid']);
  });

  it('confirms everything at once and rejects unknown ids', () => {
    const { blueprint } = applyStructureOps(
      withStructure(),
      [{ op: 'module.confirmAll' }],
      sequentialIds(),
    );
    expect(blueprint.modules.every((m) => m.status === 'confirmed')).toBe(true);
    expect(blueprint.journeys[0]!.status).toBe('confirmed');
    expect(() =>
      applyStructureOps(
        withStructure(),
        [{ op: 'module.remove', moduleId: 'zzz' }],
        sequentialIds(),
      ),
    ).toThrow(/Unknown module/);
  });
});
