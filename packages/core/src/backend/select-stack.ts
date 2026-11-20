import type {
  BackendTarget,
  BlockedCapability,
  CapabilityProfile,
  Language,
  StackRules,
  TargetSelection,
  TechState,
  ToolProfile,
} from '@go-ship/schemas';
import { answerFor } from '../tech/questions';
import { dynValue } from '../tech/stack-extras';

const RANK = { none: 0, low: 1, high: 2 } as const;
const OWN: BackendTarget[] = ['typescript', 'laravel'];

export interface StackSelectionInput {
  caps: CapabilityProfile;
  tool: ToolProfile;
  tech: TechState | null;
  rules: StackRules;
  language: Language;
  /** Stacks Go Ship can generate today (an emitter exists). Others fall back to Supabase. */
  available: BackendTarget[];
}

const fill = (s: string, vars: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

/** What the user said about stacks, existing code and hosting, in their own words. */
function answers(tech: TechState | null) {
  if (!tech) return { override: '', preference: '', existing: '', hosting: '', frontend: '' };
  const prefs = answerFor(tech, 'preferences');
  const hosting = answerFor(tech, 'dyn:hosting');
  const userChoices = tech.decisions
    .filter((d) => d.source === 'user' && ['backend', 'architecture'].includes(d.area))
    .map((d) => d.choice);
  return {
    /** A stack the user picked for the backend itself (the Backend screen's "change stack"). */
    override:
      tech.decisions
        .find((d) => d.source === 'user' && d.area === 'backend')
        ?.choice.toLowerCase() ?? '',
    preference: [
      ...userChoices,
      dynValue(tech, 'framework'),
      prefs?.value === 'preferred' ? prefs.detail : '',
    ]
      .join(' ')
      .toLowerCase(),
    existing: [dynValue(tech, 'existing'), prefs?.value === 'existing' ? prefs.detail : '']
      .join(' ')
      .toLowerCase(),
    hosting: [hosting && !hosting.skipped ? `${hosting.value} ${hosting.detail}` : '']
      .join(' ')
      .toLowerCase(),
    frontend: tech.decisions.find((d) => d.area === 'frontend')?.choice.toLowerCase() ?? '',
  };
}

const names = (text: string, words: string[]) =>
  words.some((w) =>
    new RegExp(`(^|[^a-z0-9])${w.replace(/[.]/g, '\\.')}([^a-z0-9]|$)`, 'i').test(text),
  );

/** The stack the user's words name, if any (PHP words → Laravel, Node/TS words → TypeScript). */
function named(text: string, rules: StackRules): BackendTarget | null {
  if (!text.trim()) return null;
  if (names(text, rules.signals.laravel)) return 'laravel';
  if (names(text, rules.signals.typescript)) return 'typescript';
  if (names(text, rules.signals.supabase)) return 'supabase';
  return null;
}

/**
 * Go Ship picks the backend stack (ADR 003) — non-technical users are never asked. In order:
 * the tool's limits → the user's stated preference or existing code → PHP hosting → complex
 * needs (TypeScript server) → Supabase. A stack Go Ship cannot generate yet falls back to
 * Supabase with an honest reason. Every reason is a plain sentence in the user's language.
 */
export function selectStack(i: StackSelectionInput): TargetSelection {
  const { caps, tool, rules } = i;
  const t = rules.reasons[i.language];
  const label = (s: BackendTarget) => fill(t.labels[s], { tool: tool.name });
  const needsBackend = (
    ['identity', 'money', 'concurrency', 'files', 'jobs', 'realtime'] as const
  ).some((k) => caps[k].level !== 'none');
  if (!needsBackend) return { target: 'none', reasons: [t.labels.none], blocked: [] };

  const targets = tool.backend?.targets ?? [];
  if (!targets.length)
    return {
      target: 'none',
      reasons: [`${tool.name}: no backend support.`],
      blocked: [
        {
          capability: 'identity',
          need: 'a backend',
          why: `${tool.name} has no known backend support; build the backend in another tool.`,
        },
      ],
    };

  const canServer = OWN.some((s) => targets.includes(s));
  if (!canServer)
    return targets.includes('supabase')
      ? { target: 'supabase', reasons: [fill(t.noServer, { tool: tool.name })], blocked: [] }
      : builtin(i, fill(t.builtin, { tool: tool.name }));

  const a = answers(i.tech);
  const reasons: string[] = [];
  const hostable = (s: BackendTarget) => targets.includes(s);
  /** The chosen stack, or Supabase when Go Ship cannot generate it yet. */
  const pick = (s: BackendTarget, why: string): TargetSelection => {
    if (s !== 'supabase' && !i.available.includes(s))
      return {
        target: 'supabase',
        reasons: [...reasons, why, fill(t.notReady, { stack: label(s) })],
        blocked: [],
      };
    const variant = s === 'typescript' ? (/next/.test(a.frontend) ? 'next' : 'hono') : undefined;
    const extra = variant === 'next' ? [t.variantNext] : variant === 'hono' ? [t.variantHono] : [];
    return {
      target: s,
      ...(variant ? { variant } : {}),
      reasons: [...reasons, why, ...extra],
      blocked: [],
    };
  };

  const preferred = named(a.override, rules) ?? named(a.preference, rules);
  if (preferred) {
    if (hostable(preferred))
      return pick(preferred, fill(t.preference, { stack: label(preferred), tool: tool.name }));
    reasons.push(
      fill(t.preferenceNotHosted, {
        stack: label(preferred),
        tool: tool.name,
        fallback: label('supabase'),
      }),
    );
  }
  const existing = named(a.existing, rules);
  if (existing && hostable(existing))
    return pick(existing, fill(t.existing, { stack: label(existing) }));
  if (names(a.hosting, rules.phpHosting) && hostable('laravel'))
    return pick('laravel', t.phpHosting);

  const complex = rules.complex.filter((g) =>
    g.all.every((c) => RANK[caps[c.capability].level] >= RANK[c.min]),
  );
  if (complex.length && hostable('typescript'))
    return pick(
      'typescript',
      fill(t.complex, {
        why: complex.map((g) => g.why[i.language]).join(i.language === 'ar' ? '، و' : ', and '),
      }),
    );

  if (hostable('supabase')) return pick('supabase', t.simple);
  return pick('typescript', t.simple);
}

/** Only the tool's own database (e.g. Base44): what it cannot guarantee is a decision for the user. */
function builtin(i: StackSelectionInput, reason: string): TargetSelection {
  const blocked: BlockedCapability[] = [];
  if (i.caps.concurrency.level === 'high')
    blocked.push({
      capability: 'concurrency',
      need: 'atomic bookings or stock updates',
      why: 'The built-in database has no SQL transactions or unique constraints Go Ship can verify; double bookings are possible.',
    });
  if (i.caps.money.level === 'high')
    blocked.push({
      capability: 'money',
      need: 'server-side price checks and verified payment webhooks',
      why: 'Payment rules must run on a server; check that the built-in backend functions can do this.',
    });
  return { target: 'builtin', reasons: [reason], blocked };
}
