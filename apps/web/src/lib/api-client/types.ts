import type {
  Answer,
  Blueprint,
  BlueprintDiff,
  BlueprintItem,
  BlueprintPatchInput,
  Completeness,
  CoverageState,
  Project,
  Question,
} from '@go-ship/schemas';

/** Response shapes of the web API (mirrors the services' return values). */
export interface BlueprintState {
  project: Project;
  blueprint: Blueprint;
  completeness: Completeness;
  coverage: CoverageState;
  answers: Answer[];
  versions: number[];
}

export interface ExtractResult {
  blueprint: Blueprint;
  completeness: Completeness;
  pendingInferred: BlueprintItem[];
}

export interface ConfirmRequest {
  patch?: BlueprintPatchInput;
  finalize?: boolean;
}

export interface NextQuestionResult {
  question: Question | null;
  coverage: CoverageState;
  answeredCount: number;
}

export interface AnswerResult {
  answer: Answer;
  diff: BlueprintDiff;
  blueprintVersion: number;
  coverage: CoverageState;
  nextQuestion: Question | null;
  reviewQuestionIds?: string[];
}
