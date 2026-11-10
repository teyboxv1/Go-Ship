import type { StepId, StepStatus } from '@go-ship/schemas';
import type { Lang } from './dictionary';

/** Copy for the step bar, project home and prompt screen. */
const en = {
  steps: {
    idea: 'Idea',
    grill: 'Grill Up',
    tech: 'Tech',
    design: 'Design',
    prompt: 'Prompt',
    build: 'Build',
  } satisfies Record<StepId, string>,
  stepAbout: {
    idea: 'Describe what you want to build, in your own words.',
    grill: 'Answer a few sharp questions so the plan is complete.',
    tech: 'Pick your AI coding tool and a simple setup.',
    design: 'Choose the look: style, colors and fonts.',
    prompt: 'Get the prompts to paste into your AI coding tool.',
    build: 'Build phase by phase and tick each one off.',
  } satisfies Record<StepId, string>,
  status: {
    done: 'Done',
    current: 'Next',
    open: 'Open',
    locked: 'Not yet',
  } satisfies Record<StepStatus, string>,
  detail: {
    answers: (n: number) => `${n} answers`,
    confirmed: 'Confirmed',
    chosen: 'Chosen',
    recommendedDesign: 'Recommended design',
    phases: (n: number) => `${n} phases`,
    phasesDone: (n: number, t: number) => `${n} of ${t} phases done`,
  },
  homeTitle: 'Project home',
  next: 'Continue',
  open: 'Open',
  viewPrompt: 'View my prompt',
  allDone: 'Every phase is done — try your app and use “Next prompts” for changes.',
  stepsLabel: 'Project steps',
  loading: 'Loading your project…',

  // Design screen
  designContinue: 'Continue to my prompt',
  // Prompt screen
  promptTitle: 'Your prompts',
  yourTool: 'your AI coding tool',
  promptIntro: (tool: string) =>
    `Paste these into ${tool} one at a time. Each phase ends with checks — move on when they pass.`,
  generate: 'Create my prompts',
  generating: 'Writing your prompts… this can take a minute.',
  regenerate: 'Create again',
  notReady: 'Confirm your tech stack first — the prompts are written for your tool and setup.',
  goTech: 'Go to Tech Stack',
  startHere: 'Start here',
  startPhase: (n: number, tool: string) => `Copy Phase ${n} into ${tool}`,
  startFull: (tool: string) => `Copy the full prompt into ${tool}`,
  startNote:
    'When it is built, tick the phase as done and come back for the next one. Not happy with the result? Use “Next prompts” below.',
  copy: 'Copy prompt',
  copied: 'Copied',
  showPrompt: 'Show prompt',
  hidePrompt: 'Hide prompt',
  markDone: 'Done',
  phase: (n: number, total: number) => `Phase ${n} of ${total}`,
  notesTitle: 'Good to know',
  gapNote: 'Not fully covered yet:',
  otherFormats: 'Other formats',
  fullPrompt: 'Full prompt (one paste)',
  projectFiles: 'Project files (for tools that read files)',
  filesNote:
    'Add these files to your project so your AI tool remembers the plan in every later prompt.',
  download: 'Download',
  downloadAllTitle: 'All prompts in one file',
  downloadAllNote: (phases: number) =>
    phases
      ? `${phases} phase prompts numbered in build order, the full prompt and any next prompts — as .md files in one ZIP.`
      : 'The full prompt and any next prompts — as .md files in one ZIP.',
  downloadAll: 'Download all prompts (.zip)',
  downloading: 'Preparing…',
  downloadPhase: 'Download .md',
  stale: 'You changed the plan since these prompts were written — create them again.',

  // Build check help (website)
  checkTitle: 'Check your build with Claude (optional)',
  checkBody:
    'Go Ship can read your project folder after each phase, compare it with the plan and write the exact fix prompt. This runs through Claude on your computer, not in the browser.',
  checkHow: 'How to set it up',
  checkSteps: [
    'Install Claude Code or Claude Desktop.',
    'Add the Go Ship MCP server (see the README: “Use Go Ship through MCP”).',
    'After each phase, say: “Check my build with Go Ship — my project is in /path/to/my-app”.',
  ],
  checkHistory: 'Past checks',
};

const ar: typeof en = {
  steps: {
    idea: 'الفكرة',
    grill: 'الأسئلة',
    tech: 'التقنية',
    design: 'التصميم',
    prompt: 'البرومبت',
    build: 'البناء',
  },
  stepAbout: {
    idea: 'صف ما تريد بناءه بكلماتك.',
    grill: 'أجب عن أسئلة قليلة دقيقة لتكتمل الخطة.',
    tech: 'اختر أداة البرمجة بالذكاء الاصطناعي وإعدادًا بسيطًا.',
    design: 'اختر الشكل: النمط والألوان والخطوط.',
    prompt: 'احصل على البرومبتات لتلصقها في أداتك.',
    build: 'ابنِ مرحلة بمرحلة وعلّم كل مرحلة عند انتهائها.',
  },
  status: { done: 'تم', current: 'التالي', open: 'متاح', locked: 'لاحقًا' },
  detail: {
    answers: (n: number) => `${n} إجابة`,
    confirmed: 'مؤكدة',
    chosen: 'مختار',
    recommendedDesign: 'التصميم المقترح',
    phases: (n: number) => `${n} مراحل`,
    phasesDone: (n: number, t: number) => `${n} من ${t} مراحل منتهية`,
  },
  homeTitle: 'صفحة المشروع',
  next: 'متابعة',
  open: 'فتح',
  viewPrompt: 'عرض البرومبت',
  allDone: 'كل المراحل انتهت — جرّب تطبيقك واستخدم «البرومبتات التالية» للتعديلات.',
  stepsLabel: 'خطوات المشروع',
  loading: 'جارٍ تحميل مشروعك…',
  designContinue: 'المتابعة إلى البرومبت',
  promptTitle: 'البرومبتات الخاصة بك',
  yourTool: 'أداة البرمجة لديك',
  promptIntro: (tool: string) =>
    `الصقها في ${tool} واحدة تلو الأخرى. كل مرحلة تنتهي بفحوصات — انتقل للتالية عندما تنجح.`,
  generate: 'أنشئ البرومبتات',
  generating: 'نكتب البرومبتات… قد يستغرق ذلك دقيقة.',
  regenerate: 'أنشئها من جديد',
  notReady: 'أكّد التقنية أولًا — البرومبتات تُكتب لأداتك وإعدادك.',
  goTech: 'الذهاب إلى التقنية',
  startHere: 'ابدأ من هنا',
  startPhase: (n: number, tool: string) => `انسخ المرحلة ${n} إلى ${tool}`,
  startFull: (tool: string) => `انسخ البرومبت الكامل إلى ${tool}`,
  startNote:
    'عندما تُبنى، علّم المرحلة كمنتهية وعد للمرحلة التالية. النتيجة غير مرضية؟ استخدم «البرومبتات التالية» بالأسفل.',
  copy: 'نسخ البرومبت',
  copied: 'تم النسخ',
  showPrompt: 'عرض البرومبت',
  hidePrompt: 'إخفاء البرومبت',
  markDone: 'تم',
  phase: (n: number, total: number) => `المرحلة ${n} من ${total}`,
  notesTitle: 'معلومة مفيدة',
  gapNote: 'غير مغطى بالكامل بعد:',
  otherFormats: 'صيغ أخرى',
  fullPrompt: 'البرومبت الكامل (لصقة واحدة)',
  projectFiles: 'ملفات المشروع (للأدوات التي تقرأ الملفات)',
  filesNote: 'أضف هذه الملفات إلى مشروعك لتتذكر أداتك الخطة في كل برومبت لاحق.',
  download: 'تنزيل',
  downloadAllTitle: 'كل التعليمات في ملف واحد',
  downloadAllNote: (phases: number) =>
    phases
      ? `${phases} مراحل مرقّمة بترتيب البناء، والتعليمات الكاملة وأي تعليمات لاحقة — كملفات .md في ملف ZIP واحد.`
      : 'التعليمات الكاملة وأي تعليمات لاحقة — كملفات .md في ملف ZIP واحد.',
  downloadAll: 'تنزيل كل التعليمات (.zip)',
  downloading: 'جارٍ التجهيز…',
  downloadPhase: 'تنزيل .md',
  stale: 'غيّرت الخطة بعد كتابة هذه البرومبتات — أنشئها من جديد.',
  checkTitle: 'افحص البناء مع Claude (اختياري)',
  checkBody:
    'يستطيع Go Ship قراءة مجلد مشروعك بعد كل مرحلة ومقارنته بالخطة وكتابة برومبت الإصلاح. يعمل ذلك عبر Claude على جهازك وليس في المتصفح.',
  checkHow: 'طريقة الإعداد',
  checkSteps: [
    'ثبّت Claude Code أو Claude Desktop.',
    'أضف خادم Go Ship MCP (راجع README: «Use Go Ship through MCP»).',
    'بعد كل مرحلة قل: «افحص البناء مع Go Ship — مشروعي في /path/to/my-app».',
  ],
  checkHistory: 'الفحوصات السابقة',
};

export const stepsDictionary: Record<Lang, typeof en> = { en, ar };
