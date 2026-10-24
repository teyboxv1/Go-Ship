import { BLUEPRINT_SECTIONS, type Blueprint } from '@go-ship/schemas';

/** Facts about the product that drive technical questions and recommendations (reuse — BR-05). */
export interface ProductSignals {
  accounts: boolean;
  payments: boolean;
  /** The Blueprint already says there is no payment inside the app. */
  noInAppPayment: boolean;
  integrations: string[];
  realtime: boolean;
  sensitive: boolean;
  mobileFirst: boolean;
  rtl: boolean;
  /** Mostly public content pages (SEO matters). */
  website: boolean;
  demo: boolean;
}

const INTEGRATIONS: [string, RegExp][] = [
  ['maps', /\b(map|maps|location|directions)\b|خريطة|موقع/i],
  ['email', /\b(email|newsletter)\b|بريد/i],
  ['notifications', /\b(notification|notify|push|sms|whatsapp)\b|إشعار/i],
  ['calendar', /\b(calendar|booking|appointment|schedule)\b|تقويم|حجز|موعد/i],
  ['analytics', /\b(analytics|statistics|reports?)\b|تحليلات|تقارير/i],
];

export function productSignals(bp: Blueprint, projectType: string): ProductSignals {
  const text = BLUEPRINT_SECTIONS.flatMap((s) => bp[s])
    .filter((i) => i.status !== 'rejected')
    .map((i) => i.text)
    .concat(bp.summary)
    .join('\n');
  const has = (re: RegExp) => re.test(text);
  return {
    accounts: has(/\b(sign[- ]?in|log[- ]?in|account|profile|members?|register)\b|حساب|تسجيل/i),
    payments: has(/\b(pay|payment|checkout|subscription|billing)\b|دفع|اشتراك/i),
    noInAppPayment: has(/no payment in the app|pay at the counter|cash on|counter only|الدفع عند/i),
    integrations: INTEGRATIONS.filter(([, re]) => has(re)).map(([k]) => k),
    realtime: has(/\b(live|real[- ]?time|status|chat|tracking)\b|مباشر|حالة الطلب|دردشة/i),
    sensitive: has(
      /\b(health|medical|patient|children|kids|bank|salary|passport|id card)\b|صحة|أطفال/i,
    ),
    mobileFirst: has(/mobile[- ]first|\bpwa\b|home screen|phones?\b|جوال/i),
    rtl: has(/arabic|عربي|rtl|right-to-left/i),
    website: projectType === 'website' || projectType === 'landing-page',
    demo: has(/clickable demo|prototype|demo|نموذج أولي|تجريبي/i),
  };
}
