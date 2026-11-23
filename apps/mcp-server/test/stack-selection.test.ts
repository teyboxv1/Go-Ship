import { backendContent, toolProfiles } from '@go-ship/content';
import { availableStacks, capabilityProfile, selectStack } from '@go-ship/core';
import type { BackendTarget, Language, TechDecision, TechState } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import {
  barber,
  marketplace,
  travel,
  type Sample,
} from '../../../packages/core/src/backend/test-fixtures';

/*
 * ADR 003 decision table: Go Ship picks the backend stack from the rules content
 * (content/backend/stack-rules.json), the tool, the Tech Stack answers and the app's needs.
 */

const tool = (id: string) => toolProfiles.find((t) => t.id === id)!;
const ALL: BackendTarget[] = ['supabase', 'typescript', 'laravel'];

const answer = (questionId: string, value: string, detail = '') => ({
  questionId,
  kind: 'dynamic' as 'mandatory' | 'dynamic',
  topic: questionId,
  questionText: questionId,
  value,
  detail,
  skipped: false,
  answeredAt: '2026-11-17T00:00:00Z',
});
const decision = (
  area: TechDecision['area'],
  choice: string,
  source: TechDecision['source'] = 'recommended',
): TechDecision => ({
  area,
  choice,
  reason: '',
  scope: 'now',
  source,
});
const tech = (
  answers: ReturnType<typeof answer>[] = [],
  decisions: TechDecision[] = [],
): TechState =>
  ({
    projectId: 'prj_x',
    version: 1,
    detailLevel: 'non-technical',
    answers,
    decisions,
  }) as unknown as TechState;

function pick(
  s: Sample,
  toolId: string,
  t: TechState | null = null,
  available = ALL,
  language: Language = 'en',
) {
  return selectStack({
    caps: capabilityProfile(s.blueprint, s.spec, t),
    tool: tool(toolId),
    tech: t,
    rules: backendContent.stackRules,
    language,
    available,
  });
}

describe('Go Ship picks the backend stack', () => {
  it('tools that cannot run a server get Supabase, whatever the app', () => {
    const s = pick(marketplace, 'lovable');
    expect(s.target).toBe('supabase');
    expect(s.reasons[0]).toMatch(/cannot run its own server/);
    // v0 builds Next.js apps, so it can host a TypeScript server, but not Laravel.
    expect(pick(marketplace, 'v0').target).toBe('typescript');
    expect(pick(barber, 'v0', tech([], [decision('backend', 'Laravel', 'user')]))).toMatchObject({
      target: 'supabase',
    });
  });

  it('a tool with only its own database stays there, with what it cannot guarantee', () => {
    const s = pick(travel, 'base44');
    expect(s.target).toBe('builtin');
    expect(s.blocked.map((b) => b.capability)).toEqual(['concurrency', 'money']);
  });

  it('a simple app (accounts + bookings) gets Supabase', () => {
    const s = pick(barber, 'claude-code');
    expect(s).toMatchObject({ target: 'supabase' });
    expect(s.reasons.join(' ')).toMatch(/simplest and cheapest/);
  });

  it('a marketplace with vendors gets its own TypeScript server', () => {
    const s = pick(marketplace, 'claude-code');
    expect(s.target).toBe('typescript');
    expect(s.reasons[0]).toMatch(/several shops or vendors/);
  });

  it('real payments in production make it complex; a payment prototype does not', () => {
    const live = tech([{ ...answer('maturity', 'mvp'), kind: 'mandatory' }]);
    expect(pick(travel, 'cursor', live).target).toBe('typescript');
    expect(pick(travel, 'cursor', tech()).target).toBe('supabase');
  });

  it('the TypeScript server sits inside a Next.js app, or is a Hono server next to Vite', () => {
    expect(
      pick(marketplace, 'claude-code', tech([], [decision('frontend', 'Next.js (React)')])).variant,
    ).toBe('next');
    expect(
      pick(marketplace, 'claude-code', tech([], [decision('frontend', 'React + Vite')])).variant,
    ).toBe('hono');
  });

  it('a stated preference wins when the tool can build it', () => {
    const t = tech([], [decision('backend', 'Laravel', 'user')]);
    expect(pick(barber, 'claude-code', t)).toMatchObject({ target: 'laravel' });
  });

  it('a preference the tool cannot build is said plainly, then the rules decide', () => {
    const noLaravel = {
      ...tool('claude-code'),
      backend: {
        ...tool('claude-code').backend!,
        targets: ['supabase', 'typescript'] as BackendTarget[],
      },
    };
    const s = selectStack({
      caps: capabilityProfile(barber.blueprint, barber.spec, null),
      tool: noLaravel,
      tech: tech([], [decision('backend', 'Laravel', 'user')]),
      rules: backendContent.stackRules,
      language: 'en',
      available: ALL,
    });
    expect(s.target).toBe('supabase');
    expect(s.reasons[0]).toMatch(/You asked for Own server: Laravel/);
  });

  it('existing PHP code or PHP hosting means Laravel', () => {
    expect(
      pick(
        barber,
        'claude-code',
        tech([answer('preferences', 'existing', 'Our shop runs on a Laravel app')]),
      ).target,
    ).toBe('laravel');
    expect(
      pick(barber, 'claude-code', tech([answer('dyn:hosting', 'own', 'cPanel shared hosting')]))
        .target,
    ).toBe('laravel');
  });

  it('complex apps get the TypeScript server, which Go Ship generates today', () => {
    expect(availableStacks()).toContain('typescript');
    expect(pick(marketplace, 'claude-code', null, availableStacks()).target).toBe('typescript');
  });

  it('Laravel is generated now: existing PHP code gets it from the live stack list', () => {
    expect(availableStacks()).toEqual(expect.arrayContaining(ALL));
    const php = tech([answer('preferences', 'existing', 'Our shop runs on a Laravel app')]);
    expect(pick(barber, 'claude-code', php, availableStacks()).target).toBe('laravel');
  });

  it('a stack Go Ship cannot generate falls back to Supabase, and says so', () => {
    const php = tech([answer('preferences', 'existing', 'Our shop runs on a Laravel app')]);
    const s = pick(barber, 'claude-code', php, ['supabase', 'typescript']);
    expect(s.target).toBe('supabase');
    expect(s.reasons.at(-1)).toMatch(/does not build Own server: Laravel/);
  });

  it('explains the choice in Arabic for Arabic projects', () => {
    expect(pick(marketplace, 'claude-code', null, ALL, 'ar').reasons[0]).toMatch(
      /عدة متاجر أو بائعين/,
    );
  });

  it('an app with nothing to save needs no backend', () => {
    const none = {
      ...barber,
      blueprint: { ...barber.blueprint, summary: 'A portfolio site', coreFeatures: [] },
      spec: { ...barber.spec, entities: [], roles: [], rules: [] },
    };
    expect(pick(none, 'claude-code').target).toBe('none');
  });
});
