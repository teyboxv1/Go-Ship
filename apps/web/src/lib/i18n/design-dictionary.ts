import type { Lang } from './dictionary';

/** Design Direction UI copy. Option labels and reasons come from the server in the project language. */
const en = {
  title: 'Design Direction',
  intro:
    'Pick a look for your app. Each option has a style, a color palette and fonts that fit your product — all checked for readable contrast.',
  choose: 'Use this design',
  chosen: 'Chosen',
  recommendedDefault: 'Not chosen yet — the recommended design is used if you skip this.',
  contrastOk: 'Readable contrast (WCAG AA)',
  contrastFixed: (n: number) => `${n} contrast checks need attention`,
  headings: 'Headings',
  body: 'Body',
  arabic: 'Arabic',
  sample: 'Fresh coffee, ready when you are',
  customize: 'Customize',
  primary: 'Main color',
  accent: 'Accent color',
  headingFont: 'Heading font',
  bodyFont: 'Body font',
  mode: 'Mode',
  light: 'Light',
  dark: 'Dark',
  save: 'Save changes',
  cancel: 'Cancel',
  regenerate: 'Design changed — generate the prompt again to include it.',
  credit: 'Design data adapted from UI UX Pro Max (MIT).',
};

const ar: typeof en = {
  title: 'اتجاه التصميم',
  intro:
    'اختر شكل تطبيقك. كل خيار فيه نمط ولوحة ألوان وخطوط تناسب منتجك — وكلها مفحوصة لوضوح التباين.',
  choose: 'استخدم هذا التصميم',
  chosen: 'تم الاختيار',
  recommendedDefault: 'لم تختر بعد — سيُستخدم التصميم المقترح إذا تخطيت هذه الخطوة.',
  contrastOk: 'تباين واضح (WCAG AA)',
  contrastFixed: (n: number) => `${n} من فحوصات التباين تحتاج مراجعة`,
  headings: 'العناوين',
  body: 'النص',
  arabic: 'العربي',
  sample: 'قهوة طازجة، جاهزة متى أردت',
  customize: 'تخصيص',
  primary: 'اللون الرئيسي',
  accent: 'لون التمييز',
  headingFont: 'خط العناوين',
  bodyFont: 'خط النص',
  mode: 'الوضع',
  light: 'فاتح',
  dark: 'داكن',
  save: 'حفظ التغييرات',
  cancel: 'إلغاء',
  regenerate: 'تغيّر التصميم — أنشئ الأمر من جديد ليشمله.',
  credit: 'بيانات التصميم مقتبسة من UI UX Pro Max (رخصة MIT).',
};

export const designDictionary: Record<Lang, typeof en> = { en, ar };
