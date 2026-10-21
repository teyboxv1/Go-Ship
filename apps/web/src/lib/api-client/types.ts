import type {
  Answer,
  Attachment,
  Blueprint,
  BlueprintDiff,
  Completeness,
  CoverageState,
  Message,
  Project,
  Question,
  Reference,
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
  answers: Answer[];
  versions: number[];
}

export interface RoundQuestion extends Question {
  round: number;
}

export interface Round {
  number: number;
  questions: RoundQuestion[];
  done: boolean;
  understanding: string;
}

export interface RoundResult {
  round: Round;
  coverage: CoverageState;
  answeredCount: number;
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

export type { Attachment, Message, Project, Reference, User };
