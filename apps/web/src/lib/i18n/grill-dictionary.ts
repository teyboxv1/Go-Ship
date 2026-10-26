import type { Lang } from './dictionary';

/** Grill Up question and progress copy. */
const en = {
  finishedTitle: 'Grill Up is done',
  finishedBody:
    'Your answers are above. To change one, open the Tech step and choose “Back to Questions” first — then come back here.',
  openNext: 'Go to the next step',
  questionOf: (n: number, total: number) => `Question ${n} of about ${Math.max(n, total)}`,
  tapHint: 'Tap an answer to send it. The first one is my recommendation.',
  sendSelected: (n: number) => `Send ${n} selected`,
  useRecommended: 'Use my recommendation',
  loadingProject: 'Opening your project…',
};

const ar: typeof en = {
  finishedTitle: 'انتهت الأسئلة',
  finishedBody:
    'إجاباتك بالأعلى. لتغيير إحداها افتح خطوة التقنية واختر «العودة إلى الأسئلة» أولًا، ثم ارجع إلى هنا.',
  openNext: 'الذهاب للخطوة التالية',
  questionOf: (n: number, total: number) => `السؤال ${n} من حوالي ${Math.max(n, total)}`,
  tapHint: 'اضغط على إجابة لإرسالها. الأولى هي توصيتي.',
  sendSelected: (n: number) => `إرسال ${n} مختارة`,
  useRecommended: 'استخدم توصيتي',
  loadingProject: 'جارٍ فتح مشروعك…',
};

export const grillDictionary: Record<Lang, typeof en> = { en, ar };
