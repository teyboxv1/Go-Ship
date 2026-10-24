import type { Answer, Blueprint } from '@go-ship/schemas';

/** Test-only builders (imported by *.test.ts only). */
export const emptyBlueprint = (over: Partial<Blueprint> = {}): Blueprint => ({
  projectId: 'p',
  version: 1,
  summary: '',
  goals: [],
  targetUsers: [],
  coreFeatures: [],
  pages: [],
  userFlows: [],
  constraints: [],
  uiDirection: [],
  assumptions: [],
  openQuestions: [],
  modules: [],
  journeys: [],
  structureBasis: '',
  ...over,
});

export const bankAnswer = (questionId: string, section: Answer['section']): Answer => ({
  id: `a_${questionId}`,
  projectId: 'p',
  questionId,
  kind: 'bank',
  section,
  topic: null,
  questionText: 'q',
  value: 'v',
  skipped: false,
  createdAt: 't',
});
