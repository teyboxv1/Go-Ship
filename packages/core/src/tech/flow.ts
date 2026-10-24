import {
  TECH_OPTIONS,
  type DynamicTech,
  type Expertise,
  type MandatoryTech,
  type ProjectInput,
  type TechCopyLang,
  type TechPhase,
  type TechQuestion,
  type TechState,
  type ToolProfile,
} from '@go-ship/schemas';
import { answerFor, fillCopy, mandatoryValue, nextMandatory } from './questions';
import type { ProductSignals } from './signals';

export const MAX_DYNAMIC = 6;

/** Where Tech Grill is: mandatory questions → optional questions → review → confirmed. */
export function techPhase(s: TechState): TechPhase {
  if (s.confirmed) return 'confirmed';
  if (nextMandatory(s)) return 'mandatory';
  if (!s.dynamicDone) return 'dynamic';
  return 'review';
}

/** Maps a tool name / id the user typed to a known tool profile id. */
export function matchTool(text: string, profiles: ToolProfile[]): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  return (
    profiles.find((p) => p.id === t || p.name.toLowerCase().replace(/\s+/g, '') === t)?.id ??
    profiles.find((p) => t.includes(p.name.toLowerCase().replace(/\s+/g, '')))?.id ??
    null
  );
}

export interface FlowContext {
  input: ProjectInput;
  targetTool?: string | undefined;
  signals: ProductSignals;
  copy: TechCopyLang;
  profiles: ToolProfile[];
}

/** Value already known from earlier modules; the user confirms or changes it (FR-01, BR-05). */
export function prefillFor(id: MandatoryTech, c: FlowContext): TechQuestion['prefill'] {
  const p = c.copy.prefill;
  if (id === 'maturity' && c.signals.demo) return { value: 'prototype', reason: p.blueprintDemo! };
  if (id === 'preferences' && c.input.existingProject.hasExisting)
    return { value: 'existing', reason: p.existingProject! };
  if (id === 'tool') {
    const known = c.targetTool ?? matchTool(c.input.preferredTool ?? '', c.profiles);
    if (!known) return null;
    const value = (TECH_OPTIONS.tool as readonly string[]).includes(known) ? known : 'other';
    const name = c.profiles.find((t) => t.id === known)?.name ?? known;
    const reason = fillCopy(c.targetTool ? p.targetTool! : p.inputTool!, { x: name });
    return { value, reason };
  }
  return null;
}

/** The selected tool profile (explicit choice, "Other" text, or none yet). */
export function chosenTool(s: TechState, profiles: ToolProfile[]): ToolProfile | null {
  const a = answerFor(s, 'tool');
  if (!a || a.value === 'recommend') return null;
  const id = a.value === 'other' ? matchTool(a.detail, profiles) : a.value;
  return profiles.find((p) => p.id === id) ?? null;
}

/**
 * Optional questions relevant to THIS project, most impactful first (FR-03).
 * Topics already answered or skipped, or already settled by the Product Blueprint, are not asked.
 */
export function dynamicTopics(
  s: TechState,
  signals: ProductSignals,
  tool: ToolProfile | null,
  level: Expertise,
): DynamicTech[] {
  const maturity = mandatoryValue(s, 'maturity');
  const prefs = answerFor(s, 'preferences');
  const live = maturity === 'mvp' || maturity === 'production';
  const builder = tool?.kind === 'app-builder';
  const wanted: [DynamicTech, boolean][] = [
    ['data', signals.accounts || signals.payments || live],
    ['auth', signals.accounts],
    ['payments', signals.payments && !signals.noInAppPayment],
    ['integrations', signals.integrations.length > 0],
    ['realtime', signals.realtime],
    ['security', signals.sensitive || maturity === 'production'],
    ['existing', prefs?.value === 'existing' && !prefs.detail.trim()],
    ['hosting', !!tool && !builder],
    ['devices', !signals.mobileFirst && !signals.website],
    ['ownership', builder && live],
    [
      'framework',
      level !== 'non-technical' && prefs?.value === 'preferred' && !prefs.detail.trim(),
    ],
    ['testing', level === 'vibe-coder' && live],
  ];
  const asked = s.answers.filter((a) => a.kind === 'dynamic').length;
  if (asked >= MAX_DYNAMIC) return [];
  return wanted
    .filter(([t, yes]) => yes && !answerFor(s, `dyn:${t}`))
    .map(([t]) => t)
    .slice(0, MAX_DYNAMIC - asked);
}

/** Suggested answer for a dynamic topic from what the Blueprint already says. */
export function dynamicSuggestion(topic: DynamicTech, signals: ProductSignals): string | null {
  if (topic === 'integrations' && signals.integrations.length)
    return signals.integrations.join('\n');
  if (topic === 'data') return signals.accounts || signals.payments ? 'real' : 'demo';
  if (topic === 'devices') return signals.mobileFirst ? 'phone' : 'both';
  if (topic === 'realtime') return 'yes';
  if (topic === 'auth') return 'email';
  return null;
}
