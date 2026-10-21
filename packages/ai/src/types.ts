import type {
  Blueprint,
  BlueprintSection,
  Extraction,
  ExtractedItem,
  Question,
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

/** The only way the rest of the system talks to an LLM. */
export interface AiClient {
  readonly model: string;
  extractBlueprint(input: ExtractInput): Promise<Extraction>;
  interpretAnswer(input: InterpretInput): Promise<InterpretOutput>;
  tailorQuestion(input: TailorInput): Promise<TailorOutput>;
}

export class AiError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'AiError';
  }
}
