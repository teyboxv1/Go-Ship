import type { Blueprint, BuildSpecContent, ContractDraftAiOutput } from '@go-ship/schemas';
import { emptyBlueprint } from '../grill-up/test-helpers';

/* Builders for the Phase 2 sample apps. Tests only. */

export const item = (text: string) =>
  ({ id: text, text, status: 'confirmed', source: 'user', priority: null }) as never;

export const f = (name: string, type: string, notes = '') => ({ name, type, notes });
export const entity = (name: string, fields: ReturnType<typeof f>[]) => ({
  name,
  description: name,
  fields: [f('id', 'string'), ...fields],
  relations: [],
  sampleCount: 5,
  sampleExamples: [],
});
const role = (name: string) => ({ name, description: name, can: [], cannot: [] });
export const rule = (id: string, feature: string, then: string) => ({
  id,
  feature,
  given: feature,
  when: 'the user acts',
  then,
  edgeCases: [],
  source: 'user' as const,
  screens: [],
});
export const spec = (
  entities: BuildSpecContent['entities'],
  roles: string[],
  rules: BuildSpecContent['rules'],
): BuildSpecContent => ({ entities, roles: roles.map(role), screens: [], rules });

export interface Sample {
  name: string;
  blueprint: Blueprint;
  spec: BuildSpecContent;
  draft: ContractDraftAiOutput;
}

export const bp = (summary: string, features: string[], flows: string[] = []): Blueprint => ({
  ...emptyBlueprint(),
  summary,
  coreFeatures: features.map(item),
  userFlows: flows.map(item),
});

export const op = (
  name: string,
  kind: 'query' | 'command',
  exposure: 'public' | 'authenticated' | 'internal',
  entities: string,
  roles: string,
  writes = '',
  concurrency = 'none',
  /** C1: what the AI declares (required in new drafts). */
  effect?: 'read' | 'create' | 'update' | 'delete' | 'transition',
) => ({
  name,
  source: name,
  kind,
  exposure,
  entities,
  roles,
  writes,
  concurrency,
  ...(effect ? { effect } : {}),
});

/** A fixed Supabase stack choice, for tests about the contract (not about choosing the stack). */
export const SUPABASE = { target: 'supabase' as const, reasons: ['test'], blocked: [] };
