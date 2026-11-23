import type { TechCopyLang, TechDecision, TechState, ToolProfile } from '@go-ship/schemas';
import { backendDecision, type BackendChoiceInput } from './backend-decision';
import { answerFor, fillCopy, mandatoryValue } from './questions';
import type { ProductSignals } from './signals';
import { assumptionsFor, dynValue, integrationsDecision } from './stack-extras';
import { builderStack, warningFor } from './warnings';

export interface StackInput {
  state: TechState;
  signals: ProductSignals;
  tool: ToolProfile;
  /** Did the user pick the tool, or did Go Ship recommend it (FR-07)? */
  toolSource: 'user' | 'recommended';
  copy: TechCopyLang;
  /** Backend stack choice (ADR 003): when given, Go Ship names the stack it will build and why. */
  backend?: BackendChoiceInput;
}

export interface StackResult {
  decisions: TechDecision[];
  assumptions: string[];
  unresolved: string[];
}

const dyn = dynValue;

/**
 * Rule-based Tech Stack & architecture recommendation (FR-06/08).
 * Simplest setup that meets the needs; growth is planned, not built (BR-08/09);
 * services are chosen to fit the budget (BR-10); only "now" items reach the frontend prompt (BR-11).
 */
export function recommendStack({
  state: s,
  signals,
  tool,
  toolSource,
  copy,
  backend,
}: StackInput): StackResult {
  const r = (k: string, vars: Record<string, string> = {}) => fillCopy(copy.reasons[k]!, vars);
  const ch = (k: string, vars: Record<string, string> = {}) => fillCopy(copy.choices[k]!, vars);
  const maturity = mandatoryValue(s, 'maturity');
  const scale = mandatoryValue(s, 'scale');
  const budget = mandatoryValue(s, 'budget');
  const prefs = answerFor(s, 'preferences');
  const cheap = ['free', 'lt50', 'flexible', ''].includes(budget);
  const live = maturity === 'mvp' || maturity === 'production';
  const d: TechDecision[] = [];
  const add = (x: Omit<TechDecision, 'source'> & { source?: TechDecision['source'] }) =>
    d.push({ source: 'recommended', ...x });

  add({
    area: 'tool',
    choice: tool.name,
    scope: 'now',
    source: toolSource === 'user' ? 'user' : 'recommended',
    reason: r(toolSource === 'user' ? 'tool.user' : 'tool.recommended', { x: tool.name }),
  });

  // Frontend: explicit preference > existing codebase > what the tool builds best.
  const preferred =
    dyn(s, 'framework').replace(/^none$/, '') ||
    (prefs?.value === 'preferred' ? prefs.detail.trim() : '');
  const existing = dyn(s, 'existing') || (prefs?.value === 'existing' ? prefs.detail.trim() : '');
  if (preferred)
    add({
      area: 'frontend',
      choice: preferred,
      scope: 'now',
      source: 'user',
      reason: r('frontend.user'),
    });
  else if (existing)
    add({
      area: 'frontend',
      choice: existing,
      scope: 'now',
      source: 'user',
      reason: r('frontend.user'),
    });
  else if (tool.kind === 'app-builder')
    add({
      area: 'frontend',
      choice: builderStack(tool),
      scope: 'now',
      reason: r('frontend.builder', { x: builderStack(tool), tool: tool.name }),
    });
  else if (signals.website)
    add({ area: 'frontend', choice: 'Next.js (React)', scope: 'now', reason: r('frontend.next') });
  else add({ area: 'frontend', choice: 'React + Vite', scope: 'now', reason: r('frontend.vite') });

  add({
    area: 'ui',
    choice: 'Tailwind CSS + shadcn/ui',
    scope: 'now',
    reason: [r('ui.default'), signals.rtl ? r('ui.rtl') : ''].filter(Boolean).join(' '),
  });

  const arch =
    maturity === 'production'
      ? 'arch.production'
      : maturity === 'mvp'
        ? 'arch.mvp'
        : 'arch.prototype';
  const archChoice = ch(arch);
  add({
    area: 'architecture',
    choice: archChoice,
    scope: 'now',
    reason: [r(arch), scale === 'gt10k' ? r('arch.scale') : ''].filter(Boolean).join(' '),
  });

  add({
    area: 'data',
    choice: ch('data.mock'),
    scope: 'now',
    reason: r('data.mock'),
  });

  const needsBackend =
    dyn(s, 'data') === 'real' ||
    signals.accounts ||
    (signals.payments && !signals.noInAppPayment) ||
    live;
  // Go Ship picks the stack (ADR 003): Supabase, a TypeScript server or Laravel, with plain reasons.
  add(
    backendDecision({
      needsBackend,
      cheap,
      tool,
      state: { ...s, decisions: [...d, ...s.decisions.filter((x) => x.source === 'user')] },
      backend,
      r,
      ch,
    }),
  );

  const hosting = dyn(s, 'hosting');
  if (hosting === 'own')
    add({
      area: 'hosting',
      choice: ch('hosting.own'),
      scope: 'future',
      source: 'user',
      reason: r('hosting.own'),
    });
  else if (tool.kind === 'app-builder' && hosting !== 'vercel')
    add({
      area: 'hosting',
      choice: ch('hosting.builder', { tool: tool.name }),
      scope: 'future',
      reason: r('hosting.builder', { tool: tool.name }),
    });
  else
    add({
      area: 'hosting',
      choice: ch('hosting.static'),
      scope: 'future',
      reason: r('hosting.static'),
    });

  const auth = dyn(s, 'auth');
  if (signals.accounts || (auth && auth !== 'none')) {
    const methods = auth && auth !== 'none' ? ` (${auth.split('\n').join(', ')})` : '';
    add({
      area: 'auth',
      choice: `${ch('auth.simulated')}${methods}`,
      scope: 'now',
      reason: r('auth.simulated'),
    });
  }

  const extras = integrationsDecision(s, signals, r, ch);
  if (extras) d.push(extras);

  const scaleKey =
    scale === 'gt10k' ? 'scale.large' : scale === '1k-10k' ? 'scale.medium' : 'scale.small';
  const scaleChoice = ch(scaleKey);
  add({ area: 'scalability', choice: scaleChoice, scope: 'future', reason: r(scaleKey) });

  const { assumptions, unresolved } = assumptionsFor(s, copy, r);
  return {
    decisions: d.map((x) => {
      const warning = warningFor(x, tool, maturity, copy);
      return warning ? { ...x, warning } : x;
    }),
    assumptions,
    unresolved,
  };
}

/** New recommendation keeps the user's customized areas (explicit preferences win — BR-06). */
export function keepUserChoices(fresh: TechDecision[], old: TechDecision[]): TechDecision[] {
  const mine = new Map(
    old.filter((x) => x.source === 'user' && x.area !== 'tool').map((x) => [x.area, x]),
  );
  return fresh.map((x) => (x.source === 'recommended' && mine.has(x.area) ? mine.get(x.area)! : x));
}
