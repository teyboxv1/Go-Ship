import type {
  Answer,
  Attachment,
  Blueprint,
  BlueprintDiff,
  Completeness,
  CoverageState,
  GrillPhase,
  Message,
  Project,
  Question,
  Readiness,
  Reference,
  TopicMap,
  User,
} from '@go-ship/schemas';

/** Response shapes of the web API (mirror the services' return values). */
export interface Conversation {
  project: Project;
  messages: Message[];
  references: Reference[];
  attachments: Attachment[];
  analysisPending: boolean;
}

export interface AnalyzeResult extends Conversation {
  stale: boolean;
}

export interface BlueprintState {
  project: Project;
  blueprint: Blueprint;
  completeness: Completeness;
  coverage: CoverageState;
  topics: TopicMap;
  readiness: Readiness;
  answers: Answer[];
  versions: number[];
}

export interface EditResult {
  blueprint: Blueprint;
  diff: BlueprintDiff;
  topics: TopicMap;
  readiness: Readiness;
  discardedQuestionIds: string[];
}

export interface RoundQuestion extends Question {
  round: number;
}

export interface Round {
  number: number;
  questions: RoundQuestion[];
  done: boolean;
  understanding: string;
  phase: GrillPhase;
  topics: TopicMap;
  readiness: Readiness;
}

export interface RoundResult {
  round: Round;
  coverage: CoverageState;
  answeredCount: number;
  /** Rough total for "Question 3 of about 10". */
  estimatedTotal: number;
  /** Grill Up is finished (stack confirmed): answers can be read, not changed. */
  locked?: boolean;
}

export interface AnswerRoundResult extends RoundResult {
  answers: Answer[];
  diff: BlueprintDiff;
  blueprintVersion: number;
}

export interface RoundAnswer {
  questionId: string;
  value?: string;
  accept?: boolean;
  skip?: boolean;
}

/** Module 02 output (structured Product Blueprint for Module 03). */
export interface ProductBlueprint {
  productOverview: {
    name: string;
    productType: string;
    description: string;
    purpose: { text: string }[];
  };
  targetUsers: { text: string; status: string }[];
  coreFeatures: { text: string; status: string; priority?: string }[];
  modules: { name: string; status: string; features: string[] }[];
  userJourneys: { role: string; status: string; steps: string[] }[];
  uiDirection: { text: string }[];
  unresolved: { openQuestions: string[]; unconfirmedAssumptions: string[]; conflicts: string[] };
  preferredLanguage: string;
  readiness: Readiness;
}

export type { Attachment, Message, Project, Reference, User };
