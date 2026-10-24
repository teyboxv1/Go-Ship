import type { Blueprint, Language, StructureProposal } from '@go-ship/schemas';

/** Keyword groups for the offline structure proposal: [English name, Arabic name, pattern]. */
const GROUPS: [string, string, RegExp][] = [
  [
    'Admin & Management',
    'الإدارة',
    /\b(admin|owner|manage|dashboard|staff|sold ?out)\b|إدارة|مالك|لوحة/i,
  ],
  [
    'Loyalty & Rewards',
    'الولاء والمكافآت',
    /\b(loyalty|stars?|points?|rewards?)\b|ولاء|نقاط|نجوم/i,
  ],
  [
    'Ordering & Booking',
    'الطلب والحجز',
    /\b(order|cart|checkout|pay|book|booking|reserve|pickup)\b|طلب|حجز|دفع|سلة/i,
  ],
  [
    'Browse & Discover',
    'التصفح',
    /\b(menu|catalog|browse|search|products?|listings?|gallery)\b|قائمة|تصفح|بحث/i,
  ],
  [
    'Account & History',
    'الحساب والسجل',
    /\b(account|sign|login|profile|receipts?|history)\b|حساب|تسجيل|إيصال|سجل/i,
  ],
  [
    'Info & Contact',
    'المعلومات والتواصل',
    /\b(map|location|hours|contact|about)\b|موقع|خريطة|ساعات|تواصل/i,
  ],
];

const live = <T extends { status: string }>(xs: T[]) => xs.filter((x) => x.status !== 'rejected');

function journeysFrom(bp: Blueprint, lang: Language): StructureProposal['journeys'] {
  const flows = live(bp.userFlows).filter((f) => /→|->/.test(f.text));
  if (flows.length) {
    return flows.slice(0, 3).map((f) => {
      const [, role, rest] = /^([^:→]{1,30}):\s*(.+)$/.exec(f.text) ?? [null, null, f.text];
      return {
        role: role?.trim() || (lang === 'ar' ? 'المستخدم' : 'User'),
        steps: rest!
          .split(/→|->/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 8),
      };
    });
  }
  const pages = live(bp.pages)
    .map((p) => p.text.split(/[:(—]/)[0]!.trim())
    .filter(Boolean);
  const steps = (pages.length >= 2 ? pages : live(bp.coreFeatures).map((f) => f.text)).slice(0, 6);
  const role = live(bp.targetUsers)[0]?.text.slice(0, 40) ?? (lang === 'ar' ? 'المستخدم' : 'User');
  return [{ role, steps: [lang === 'ar' ? 'فتح التطبيق' : 'Open the app', ...steps] }];
}

/** Deterministic offline proposal: features grouped by keyword, journeys from flows or pages. */
export function fakeStructure(bp: Blueprint, lang: Language): StructureProposal {
  const buckets = new Map<string, string[]>();
  for (const f of live(bp.coreFeatures)) {
    const g = GROUPS.find(([, , re]) => re.test(f.text));
    const name = g
      ? lang === 'ar'
        ? g[1]
        : g[0]
      : lang === 'ar'
        ? 'الميزات الرئيسية'
        : 'Main Features';
    buckets.set(name, [...(buckets.get(name) ?? []), f.id]);
  }
  return {
    modules: [...buckets].map(([name, featureIds]) => ({ name, featureIds })),
    journeys: journeysFrom(bp, lang),
  };
}
