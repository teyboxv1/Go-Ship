import type { Lang } from '@/lib/i18n/dictionary';

/** V1: the words for each rule status on the Backend screen (core `RuleStatusState`). */
export const ruleStatusCopy: Record<Lang, Record<string, string>> = {
  en: {
    title: 'Who enforces each rule',
    intro:
      'Go Ship generates what it can enforce. Rules only your app’s own code can enforce are left to your coding agent: their action is refused until it builds them, and a notification never blocks an action. Nothing here says your app is ready for production.',
    enforced: 'Automatically enforced',
    enforced_untested: 'Automatically enforced, no generated test',
    requires_implementation: 'Requires implementation',
    implemented_not_verified: 'Implemented, not verified',
    reported: 'Tests reported passing by you',
    failed: 'Reported tests failed',
    blocked: 'Blocked for safety',
    none: 'This stack ships no test manifest, so there is nothing to show yet.',
  },
  ar: {
    title: 'من يطبّق كل قاعدة',
    intro:
      'يولّد Go Ship ما يستطيع تطبيقه. القواعد التي لا يطبّقها إلا كود تطبيقك تُترك لوكيل البرمجة: يُرفض إجراؤها حتى يبنيها، ولا يوقف الإشعار أي إجراء. لا شيء هنا يعني أن تطبيقك جاهز للإنتاج.',
    enforced: 'مطبّقة تلقائيًا',
    enforced_untested: 'مطبّقة تلقائيًا، بلا اختبار مولَّد',
    requires_implementation: 'تتطلب تنفيذًا',
    implemented_not_verified: 'منفّذة، غير متحقَّق منها',
    reported: 'اختبارات أبلغتَ بنجاحها',
    failed: 'اختبارات مُبلَّغ عنها فشلت',
    blocked: 'محجوبة للسلامة',
    none: 'هذه الحزمة بلا قائمة اختبارات، فلا شيء لعرضه بعد.',
  },
};
