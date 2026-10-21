import type {
  AiQuestion,
  Blueprint,
  BlueprintSection,
  Expertise,
  Extraction,
  ExtractedItem,
  Language,
  Question,
  UserProjectType,
} from '@go-ship/schemas';

export interface ExtractInput {
  name: string;
  ideaText: string;
  projectType: string;
  expertise: string;
  existing?: string;
  urls: string[];
  inspiration?: string;
}

export interface AnalyzeInput {
  language: Language;
  projectName: string;
  projectType: string;
  typeSource: string;
  messages: string[];
  references: { label: string; text: string }[];
  images: { name: string; mime: string; base64: string }[];
  confirmed: string[];
}

export interface AnalyzeOutput {
  acknowledgment: string;
  projectName: string;
  suggestedProjectType: UserProjectType;
  expertise: Expertise;
  extraction: Extraction;
  conflicts: string[];
}

export interface InterpretInput {
  section: string;
  /** Blueprint section to add to; null = add nothing. */
  mapsTo: BlueprintSection | null;
  question: string;
  answer: string;
  blueprint: Blueprint;
}

export interface InterpretOutput {
  add: { section: BlueprintSection; item: ExtractedItem }[];
  /** Existing items this answer makes more specific: same id, merged text. */
  refine: { itemId: string; text: string }[];
  conflicts: string[];
}

export interface TailorInput {
  question: Question;
  expertise: string;
  blueprint: Blueprint;
}

export interface TailorOutput {
  text: string;
  recommended: { value: string; reason: string };
}

export interface GrillRoundInput {
  language: Language;
  expertise: Expertise;
  projectType: string;
  blueprint: Blueprint;
  conversation: string;
  history: { question: string; answer: string }[];
  thinSections: string[];
  round: number;
  maxQuestions: number;
}

export interface GrillRoundOutput {
  questions: AiQuestion[];
  done: boolean;
  understanding: string;
}

/** The only way the rest of the system talks to an LLM. */
export interface AiClient {
  readonly model: string;
  /** False for the offline fake: Grill Up then falls back to the question bank. */
  readonly canInterview: boolean;
  extractBlueprint(input: ExtractInput): Promise<Extraction>;
  analyzeInput(input: AnalyzeInput): Promise<AnalyzeOutput>;
  interpretAnswer(input: InterpretInput): Promise<InterpretOutput>;
  tailorQuestion(input: TailorInput): Promise<TailorOutput>;
  grillRound(input: GrillRoundInput): Promise<GrillRoundOutput>;
}

export class AiError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'AiError';
  }
}
