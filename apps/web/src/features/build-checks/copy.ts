import type { Lang } from '@/lib/i18n/dictionary';

/** UI copy for the build-check panel. */
export const buildCheckCopy: Record<Lang, Record<string, string>> = {
  en: {
    title: 'Check your build',
    intro:
      'After you build each phase, ask Claude (with the Go Ship MCP server) to check it. Go Ship reads your project folder, compares it with this plan and writes the exact fix prompt.',
    howTo: 'In Claude Code or Claude Desktop, say:',
    say: 'Check my build with Go Ship — my project is in /path/to/my-app',
    none: 'No checks yet.',
    passed: 'Passed',
    needsFixes: 'Needs fixes',
    phase: 'Phase',
    score: 'Score',
    fixPrompt: 'Fix prompt',
    nextPrompt: 'Next phase prompt',
    files: 'files',
    aiReviewed: 'AI-reviewed',
    staticOnly: 'Code scan',
    progress: 'Phases passed',
    copy: 'Copy',
    copied: 'Copied',
  },
  ar: {
    title: 'افحص ما بنيته',
    intro:
      'بعد بناء كل مرحلة، اطلب من Claude (مع خادم Go Ship MCP) فحصها. يقرأ Go Ship مجلد مشروعك ويقارنه بالخطة ويكتب برومبت الإصلاح الدقيق.',
    howTo: 'في Claude Code أو Claude Desktop قل:',
    say: 'افحص البناء باستخدام Go Ship — مشروعي في ‎/path/to/my-app',
    none: 'لا توجد فحوصات بعد.',
    passed: 'نجحت',
    needsFixes: 'تحتاج إصلاحات',
    phase: 'المرحلة',
    score: 'النتيجة',
    fixPrompt: 'برومبت الإصلاح',
    nextPrompt: 'برومبت المرحلة التالية',
    files: 'ملفات',
    aiReviewed: 'راجعه الذكاء الاصطناعي',
    staticOnly: 'فحص الكود',
    progress: 'المراحل الناجحة',
    copy: 'نسخ',
    copied: 'تم النسخ',
  },
};
