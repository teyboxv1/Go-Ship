import { describe, expect, it } from 'vitest';
import type { BlueprintItem } from '@go-ship/schemas';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { assessReadiness, computeTopics, uncoveredTopics } from './compute-topics';

const item = (id: string, status: BlueprintItem['status'], extra: Partial<BlueprintItem> = {}) => ({
  id,
  text: id,
  source: 'user' as const,
  status,
  ...extra,
});

const covered = () =>
  emptyBlueprint({
    goals: [item('g', 'confirmed')],
    targetUsers: [item('u', 'confirmed')],
    coreFeatures: [item('f1', 'confirmed'), item('f2', 'confirmed')],
    uiDirection: [item('ui', 'confirmed')],
    modules: [
      { id: 'm', name: 'Main', source: 'inferred', status: 'confirmed', featureIds: ['f1'] },
    ],
    journeys: [
      {
        id: 'j',
        role: 'Customer',
        source: 'inferred',
        status: 'unconfirmed',
        steps: [item('s1', 'unconfirmed'), item('s2', 'unconfirmed')].map((s) => ({
          id: s.id,
          label: s.text,
          source: 'inferred' as const,
          status: s.status,
        })),
      },
    ],
  });

describe('computeTopics', () => {
  it('classifies missing, partial (proposed only or summary hint) and covered', () => {
    const t = computeTopics(
      emptyBlueprint({
        summary: 'A coffee app',
        targetUsers: [item('u', 'unconfirmed', { source: 'inferred' })],
        coreFeatures: [item('f1', 'confirmed')],
      }),
    );
    expect(t.purpose.status).toBe('partial'); // summary only
    expect(t.targetUsers.status).toBe('partial');
    expect(t.coreFeatures.status).toBe('covered'); // only one live feature → one is enough
    expect(t.modules.status).toBe('missing');
    expect(t.uiDirection.status).toBe('missing');
  });

  it('ignores rejected items and marks topics named by an open conflict as conflicting', () => {
    const bp = covered();
    bp.uiDirection = [item('ui', 'rejected')];
    bp.openQuestions = [item('c', 'unconfirmed', { tag: 'conflict', topic: 'targetUsers' })];
    const t = computeTopics(bp);
    expect(t.uiDirection.status).toBe('missing');
    expect(t.targetUsers.status).toBe('conflicting');
    expect(uncoveredTopics(t)).toEqual(['targetUsers', 'uiDirection']);
  });

  it('needs every live module confirmed', () => {
    const bp = covered();
    bp.modules.push({
      id: 'm2',
      name: 'Admin',
      source: 'inferred',
      status: 'unconfirmed',
      featureIds: [],
    });
    expect(computeTopics(bp).modules).toEqual({ status: 'partial', confirmed: 1, proposed: 1 });
  });
});

describe('assessReadiness', () => {
  it('is ready when topics are covered, a journey exists and no conflict is open', () => {
    expect(assessReadiness(covered())).toEqual({ coreCovered: true, ready: true, blockers: [] });
  });

  it('lists blockers', () => {
    const bp = covered();
    bp.journeys = [];
    bp.openQuestions = [item('c', 'unconfirmed', { tag: 'conflict' })];
    bp.goals = [];
    expect(assessReadiness(bp)).toEqual({
      coreCovered: false,
      ready: false,
      blockers: ['topics', 'journey', 'conflicts'],
    });
  });
});
