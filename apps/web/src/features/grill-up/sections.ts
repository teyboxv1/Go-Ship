import type { CoverageSection, QuestionKind } from '@go-ship/schemas';

/** UI copy for coverage sections and question kinds. */
export const COVERAGE_LABELS: Record<CoverageSection, string> = {
  'pages-structure': 'Pages',
  'navigation-journeys': 'Navigation',
  'ui-ux-direction': 'Look & feel',
  components: 'Components',
  'interactions-rules': 'Rules',
  'forms-validation': 'Forms',
  'ui-states': 'States',
  responsiveness: 'Responsive',
  'mock-data': 'Mock data',
  'code-organization': 'Code',
};

export const KIND_LABELS: Record<QuestionKind, string> = {
  bank: 'Question',
  confirm: 'Confirm an assumption',
  challenge: 'Resolve a conflict',
  followup: 'Follow-up',
};
