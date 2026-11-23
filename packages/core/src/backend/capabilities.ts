import {
  BLUEPRINT_SECTIONS,
  type Blueprint,
  type BuildSpecContent,
  type Capability,
  type CapabilityLevel,
  type CapabilityProfile,
  type TechState,
} from '@go-ship/schemas';
import { mandatoryValue } from '../tech/questions';
import { productSignals } from '../tech/signals';

const TENANT =
  /\b(vendors?|sellers?|merchants?|hosts?|providers?|organi[sz]ations?|tenants?|stores? owners?|shops? owners?|agenc(y|ies)|clinics?|salons?)\b/i;
const STAFF =
  /\b(admin|administrator|staff|manager|owner|operator|moderator|agent|barber|employee|support)\b/i;
const CONCURRENCY =
  /\b(book(ing)?s?|reserv\w*|slots?|seats?|stock|inventory|availability|available|capacity|sold out|tickets?)\b|حجز|مخزون/i;
const MONEY = /\b(pay|payment|checkout|refund|subscription|billing|invoice|deposit|wallet)\b|دفع/i;
const FILES =
  /\b(upload|attachment|document|avatar|photo upload|image upload|resume|cv|receipt)\b|رفع/i;
const PRIVATE_FILES =
  /\b(passport|id card|national id|medical|prescription|contract|invoice|resume|cv)\b/i;
const JOBS =
  /\b(remind\w*|email|sms|whatsapp|notif\w*|schedul\w*|expir\w*|recurring|newsletter|digest)\b|تذكير|إشعار/i;
const LIVE = /\b(chat|tracking|live location|live status)\b|دردشة/i;

interface Source {
  text: string;
  label: string;
}

/** Not facts about what is built now: unanswered questions and guesses (S5 gap 19). */
const NOT_NOW = new Set<string>(['openQuestions', 'assumptions']);
const LATER = /\b(later|future|phase 2|not in (this|the first) (build|version)|out of scope)\b/i;

/** Every confirmed fact about what is built now, with a short label for evidence. */
function sources(bp: Blueprint, spec: BuildSpecContent | null): Source[] {
  const items = BLUEPRINT_SECTIONS.filter((s) => !NOT_NOW.has(s)).flatMap((s) =>
    bp[s]
      .filter((i) => i.status !== 'rejected' && !LATER.test(i.text))
      .map((i) => ({ text: i.text, label: `${s}: ${i.text}` })),
  );
  const rules = (spec?.rules ?? []).map((r) => ({
    text: `${r.feature} ${r.given} ${r.when} ${r.then}`,
    label: `rule ${r.id}`,
  }));
  const fields = (spec?.entities ?? []).map((e) => ({
    text: `${e.name} ${e.fields.map((f) => f.name).join(' ')}`,
    label: `entity ${e.name}`,
  }));
  return [
    { text: bp.summary, label: 'summary' },
    ...items,
    ...rules.filter((r) => !LATER.test(r.text)),
    ...fields,
  ];
}

/** Words of what the Tech Stack planned for later (`future` scope): never evidence for now. */
const laterWords = (tech: TechState | null) =>
  (tech?.decisions ?? [])
    .filter((d) => d.scope === 'future')
    .map((d) => `${d.area} ${d.choice}`.toLowerCase())
    .join(' ');

const cap = (level: CapabilityLevel, evidence: string[] = []): Capability => ({
  level,
  evidence: [...new Set(evidence)].slice(0, 5),
});

/**
 * What the app needs from a backend, one dimension at a time (Phase 2, §5.1). Entity count is not
 * a dimension: a 3-table booking app needs more care than a 12-table catalog.
 */
export function capabilityProfile(
  bp: Blueprint,
  spec: BuildSpecContent | null,
  tech: TechState | null,
  projectType = 'web-application',
): CapabilityProfile {
  const src = sources(bp, spec);
  const later = laterWords(tech);
  // A hit only counts when the word that matched is not something planned for later.
  const now = (re: RegExp, text: string) => {
    const words = [...text.matchAll(new RegExp(re.source, re.flags.replace('g', '') + 'g'))].map(
      (m) => m[0].toLowerCase(),
    );
    return words.some((w) => !later.includes(w));
  };
  const hits = (re: RegExp) => src.filter((s) => now(re, s.text)).map((s) => s.label);
  const signals = productSignals(bp, projectType);
  const roles = spec?.roles ?? [];
  const roleText = roles.map((r) => `${r.name} ${r.description}`).join(' ');

  const staff = roles.filter((r) => STAFF.test(r.name)).map((r) => `role ${r.name}`);
  const identity =
    roles.length >= 3 || staff.length
      ? cap('high', [...staff, ...roles.map((r) => `role ${r.name}`)])
      : signals.accounts || roles.length === 2
        ? cap('low', hits(/sign|log ?in|account|profile/i))
        : cap('none');

  const tenant = TENANT.test(roleText) ? hits(TENANT) : [];
  const ownership = tenant.length
    ? cap('high', tenant)
    : identity.level !== 'none'
      ? cap('low', ['signed-in users own their records'])
      : cap('none');

  const money =
    signals.payments && !signals.noInAppPayment
      ? cap('high', hits(MONEY))
      : hits(/\b(price|cart|order)\b/i).length
        ? cap('low', hits(/\b(price|cart|order)\b/i))
        : cap('none');

  const conc = hits(CONCURRENCY);
  const concurrency = conc.length ? cap('high', conc) : cap('none');

  const integrationNames = [
    ...signals.integrations.filter((n) => !later.includes(n.toLowerCase())),
    ...(money.level === 'high' ? ['payments'] : []),
  ];
  const integrations =
    integrationNames.length >= 3 || money.level === 'high'
      ? cap('high', integrationNames)
      : integrationNames.length
        ? cap('low', integrationNames)
        : cap('none');

  const fileHits = hits(FILES);
  const files = fileHits.length
    ? cap(hits(PRIVATE_FILES).length ? 'high' : 'low', fileHits)
    : cap('none');

  const jobHits = hits(JOBS);
  const jobs =
    jobHits.length >= 3 ? cap('high', jobHits) : jobHits.length ? cap('low', jobHits) : cap('none');

  const realtime = hits(LIVE).length
    ? cap('high', hits(LIVE))
    : signals.realtime
      ? cap('low', hits(/live|real[- ]?time|status/i))
      : cap('none');

  const personalData = signals.sensitive
    ? cap('high', hits(/health|medical|patient|children|kids|bank|salary|passport|id card/i))
    : identity.level !== 'none' || money.level !== 'none'
      ? cap('low', ['names, emails and phone numbers of users'])
      : cap('none');

  const scaleAnswer = tech ? mandatoryValue(tech, 'scale') : '';
  const scale =
    scaleAnswer === 'gt10k'
      ? cap('high', ['tech: more than 10k users'])
      : scaleAnswer === '1k-10k'
        ? cap('low', ['tech: 1k–10k users'])
        : cap('none', scaleAnswer ? [`tech: ${scaleAnswer}`] : []);

  const maturity = tech ? mandatoryValue(tech, 'maturity') : '';
  const ops =
    maturity === 'production'
      ? cap('high', ['tech: production launch'])
      : maturity === 'mvp'
        ? cap('low', ['tech: MVP with real users'])
        : cap('none', maturity ? [`tech: ${maturity}`] : []);

  return {
    identity,
    ownership,
    money,
    concurrency,
    integrations,
    files,
    jobs,
    realtime,
    personalData,
    scale,
    ops,
  };
}
