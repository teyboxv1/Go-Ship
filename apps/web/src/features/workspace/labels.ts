import type { CoverageSection } from '@go-ship/schemas';
import type { Lang } from '@/lib/i18n/dictionary';

/** UI copy for coverage areas. */
export const COVERAGE_LABELS: Record<Lang, Record<CoverageSection, string>> = {
  en: {
    'pages-structure': 'Pages',
    'navigation-journeys': 'Journeys',
    'ui-ux-direction': 'Look & feel',
    components: 'Components',
    'interactions-rules': 'Rules',
    'forms-validation': 'Forms',
    'ui-states': 'States',
    responsiveness: 'Devices',
    'mock-data': 'Content',
    'code-organization': 'Build',
  },
  ar: {
    'pages-structure': 'الصفحات',
    'navigation-journeys': 'رحلة المستخدم',
    'ui-ux-direction': 'الشكل والإحساس',
    components: 'العناصر',
    'interactions-rules': 'القواعد',
    'forms-validation': 'النماذج',
    'ui-states': 'الحالات',
    responsiveness: 'الأجهزة',
    'mock-data': 'المحتوى',
    'code-organization': 'البناء',
  },
};
