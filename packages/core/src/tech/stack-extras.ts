import type { TechCopyLang, TechDecision, TechState } from '@go-ship/schemas';
import { answerFor, mandatoryValue } from './questions';
import type { ProductSignals } from './signals';

export type Reason = (key: string, vars?: Record<string, string>) => string;

/** Answer of a dynamic question ('' when unanswered or skipped). */
export const dynValue = (s: TechState, t: string) => {
  const a = answerFor(s, `dyn:${t}`);
  return a && !a.skipped ? a.value : '';
};

/** Payments, integrations, live updates and sensitive data — all planned for later (FR-10). */
export function integrationsDecision(
  s: TechState,
  signals: ProductSignals,
  r: Reason,
  ch: Reason,
): TechDecision | null {
  const pay = dynValue(s, 'payments');
  const extras: string[] = [];
  const why: string[] = [];
  if (signals.payments && !signals.noInAppPayment && pay !== 'none') {
    extras.push(ch(pay === 'local' ? 'pay.local' : 'pay.card'));
    why.push(r('payments'));
  }
  const integrations = (dynValue(s, 'integrations') || signals.integrations.join('\n'))
    .split('\n')
    .filter(Boolean);
  if (integrations.length) {
    extras.push(integrations.join(', '));
    why.push(r('integrations.list'));
  }
  if (dynValue(s, 'realtime') === 'yes') {
    extras.push(ch('live'));
    why.push(r('realtime'));
  }
  const sensitive = dynValue(s, 'security')
    .split('\n')
    .filter((x) => x && x !== 'none');
  if (sensitive.length || signals.sensitive) {
    extras.push(ch('sensitive', { x: sensitive.join(', ') || ch('sensitive.yes') }));
    why.push(r('security'));
  }
  if (!extras.length) return null;
  return {
    area: 'integrations',
    choice: extras.join(' · '),
    scope: 'future',
    source: 'recommended',
    reason: why.join(' '),
  };
}

/** Clearly labelled assumptions (BR-07) and skipped topics kept as unresolved (FR-03). */
export function assumptionsFor(s: TechState, copy: TechCopyLang, r: Reason) {
  const maturity = mandatoryValue(s, 'maturity');
  const scale = mandatoryValue(s, 'scale');
  const budget = mandatoryValue(s, 'budget');
  return {
    assumptions: [
      ...(maturity === 'not-sure' ? [r('assume.maturity')] : []),
      ...(scale === 'not-sure' ? [r('assume.scale')] : []),
      ...(budget === 'flexible' ? [r('assume.budget')] : []),
    ],
    unresolved: s.answers
      .filter((a) => a.kind === 'dynamic' && a.skipped)
      .map((a) => r('unresolved', { x: copy.dynamic[a.topic]?.title ?? a.topic })),
  };
}
