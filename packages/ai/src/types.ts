import type { Blueprint, Extraction, ExtractedItem, BlueprintSection } from '@go-ship/schemas';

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
  question: string;
  answer: string;
  blueprint: Blueprint;
}

export interface InterpretOutput {
  add: { section: BlueprintSection; item: ExtractedItem }[];
}

/** The only way the rest of the system talks to an LLM. */
export interface AiClient {
  readonly model: string;
  extractBlueprint(input: ExtractInput): Promise<Extraction>;
  interpretAnswer(input: InterpretInput): Promise<InterpretOutput>;
}

export class AiError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'AiError';
  }
}
