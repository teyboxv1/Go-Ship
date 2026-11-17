import {
  BuildSpecAiOutputSchema,
  ContractDraftAiOutputSchema,
  ExtractionSchema,
  StructureProposalSchema,
} from '@go-ship/schemas';
import type { z } from 'zod';
import {
  AnalyzeOutputSchema,
  FollowUpOutputSchema,
  GrillRoundOutputSchema,
  ReviewBuildOutputSchema,
  InterpretOutputSchema,
  TailorOutputSchema,
  TechQuestionOutputSchema,
} from './interpret.schema';
import { buildSpecVars } from './build-spec-vars';
import { contractDraftVars } from './contract-draft-vars';
import { structureVars } from './structure-vars';
import { fillTemplate, loadPrompt, type PromptName } from './template';
import type {
  AiClient,
  AnalyzeInput,
  ExtractInput,
  FollowUpInput,
  GrillRoundInput,
  InterpretInput,
  BuildSpecInput,
  ContractDraftInput,
  ProposeStructureInput,
  ReviewBuildInput,
  TailorInput,
  TechQuestionInput,
} from './types';

const LANG = { en: 'English', ar: 'Arabic' } as const;

export interface PromptImage {
  name: string;
  mime: string;
  base64: string;
}

/** One structured LLM task: filled prompt text (+ images) and the Zod schema the answer must match. */
export interface PromptRequest<T extends z.ZodType> {
  task: PromptName;
  text: string;
  images: PromptImage[];
  schema: T;
}

/** Executes a request: the Claude API, or the MCP host assistant (host mode). */
export type PromptRunner = <T extends z.ZodType>(req: PromptRequest<T>) => Promise<z.infer<T>>;

/**
 * All Go Ship LLM tasks, independent of who runs them. Each fills its `.md` template with
 * explicit variables and validates the output against its schema (go-ship-ai-prompts rules).
 */
export function createPromptClient(
  model: string,
  run: PromptRunner,
  extra: Partial<AiClient> = {},
): AiClient {
  const ask = <T extends z.ZodType>(
    task: PromptName,
    vars: Record<string, string>,
    schema: T,
    images: PromptImage[] = [],
  ) => run({ task, text: fillTemplate(loadPrompt(task), vars), images, schema });

  return {
    model,
    canInterview: true,
    extractBlueprint: (i: ExtractInput) =>
      ask(
        'extract-blueprint',
        {
          name: i.name,
          projectType: i.projectType,
          expertise: i.expertise,
          existing: i.existing ?? 'No — new idea',
          urls: i.urls.join(', ') || 'none',
          inspiration: i.inspiration ?? 'none',
          ideaText: i.ideaText,
        },
        ExtractionSchema,
      ),
    analyzeInput: (i: AnalyzeInput) =>
      ask(
        'analyze-input',
        {
          language: LANG[i.language],
          projectType: i.projectType,
          typeSource: i.typeSource,
          projectName: i.projectName || '(none yet)',
          messages: i.messages.map((m, n) => `[${n + 1}] ${m}`).join('\n\n'),
          references: i.references.map((r) => `### ${r.label}\n${r.text}`).join('\n\n') || 'none',
          confirmed: i.confirmed.join('\n') || 'none',
        },
        AnalyzeOutputSchema,
        i.images,
      ),
    interpretAnswer: (i: InterpretInput) =>
      ask(
        'interpret-answer',
        {
          section: i.section,
          mapsTo: i.mapsTo ?? 'none',
          question: i.question,
          answer: i.answer,
          blueprint: JSON.stringify(i.blueprint),
        },
        InterpretOutputSchema,
      ),
    tailorQuestion: (i: TailorInput) =>
      ask(
        'tailor-question',
        {
          expertise: i.expertise,
          blueprint: JSON.stringify(i.blueprint),
          question: i.question.text,
          answerType: i.question.answerType,
          options: i.question.options.join(', ') || 'none',
          recommended: i.question.recommended.value,
        },
        TailorOutputSchema,
      ),
    grillRound: (i: GrillRoundInput) =>
      ask(
        'grill-round',
        {
          language: LANG[i.language],
          expertise: i.expertise,
          projectType: i.projectType,
          blueprint: JSON.stringify(i.blueprint),
          conversation: i.conversation,
          history: i.history.map((h) => `- ${h.question} → ${h.answer}`).join('\n') || 'none yet',
          thinSections: i.thinSections.join(', ') || 'none',
          round: String(i.round),
          maxQuestions: String(i.maxQuestions),
          phase: i.phase,
          topics:
            Object.entries(i.topics)
              .map(([t, st]) => `${t}: ${st}`)
              .join('; ') || 'none',
        },
        GrillRoundOutputSchema,
      ),
    techQuestion: (i: TechQuestionInput) =>
      ask(
        'tech-question',
        {
          language: LANG[i.language],
          level: i.level,
          product: i.product,
          answers: i.answers.map((a) => `- ${a.question} → ${a.answer}`).join('\n') || 'none yet',
          candidates: i.candidates.join(', '),
        },
        TechQuestionOutputSchema,
      ),
    proposeStructure: (i: ProposeStructureInput) =>
      ask(
        'propose-structure',
        { language: LANG[i.language], ...structureVars(i) },
        StructureProposalSchema,
      ),
    followUp: (i: FollowUpInput) =>
      ask(
        'follow-up',
        {
          language: LANG[i.language],
          tool: i.tool,
          feedback: i.feedback,
          kind: i.kind,
          context: i.context,
          history: i.history.join('\n') || 'none',
        },
        FollowUpOutputSchema,
      ),
    buildSpec: (i: BuildSpecInput) => ask('build-spec', buildSpecVars(i), BuildSpecAiOutputSchema),
    contractDraft: (i: ContractDraftInput) =>
      ask('backend-contract', contractDraftVars(i), ContractDraftAiOutputSchema),
    reviewBuild: (i: ReviewBuildInput) =>
      ask(
        'review-build',
        {
          language: LANG[i.language],
          tool: i.tool,
          phase: String(i.phase),
          phaseTitle: i.phaseTitle,
          checks: i.checks.map((c) => `- ${c}`).join('\n') || '- (none)',
          requirements: i.requirements.map((r) => `- ${r}`).join('\n') || '- (none)',
          staticFindings: i.staticFindings.map((f) => `- ${f}`).join('\n') || '- (none)',
          files: i.files.map((f) => `=== ${f.path} ===\n${f.content}`).join('\n\n'),
        },
        ReviewBuildOutputSchema,
      ),
    ...extra,
  };
}
