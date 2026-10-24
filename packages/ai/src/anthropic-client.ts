import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { ExtractionSchema, StructureProposalSchema } from '@go-ship/schemas';
import type { z } from 'zod';
import {
  AnalyzeOutputSchema,
  GrillRoundOutputSchema,
  InterpretOutputSchema,
  TailorOutputSchema,
  TechQuestionOutputSchema,
} from './interpret.schema';
import { fillTemplate, loadPrompt } from './template';
import {
  AiError,
  type AiClient,
  type AnalyzeInput,
  type ExtractInput,
  type GrillRoundInput,
  type InterpretInput,
  type ProposeStructureInput,
  type TechQuestionInput,
  type TailorInput,
} from './types';
import { structureVars } from './structure-vars';

export interface AnthropicClientOptions {
  model?: string;
  apiKey?: string;
}

type Content = string | Anthropic.ContentBlockParam[];
const LANG = { en: 'English', ar: 'Arabic' } as const;

export function createAnthropicClient(opts: AnthropicClientOptions = {}): AiClient {
  const client = new Anthropic(opts.apiKey ? { apiKey: opts.apiKey } : {});
  const model = opts.model ?? 'claude-opus-5-5';

  async function structured<T extends z.ZodType>(content: Content, schema: T): Promise<z.infer<T>> {
    let lastError: unknown;
    let messages: Anthropic.MessageParam[] = [{ role: 'user', content }];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await client.messages.parse({
          model,
          max_tokens: 16000,
          output_config: { effort: 'medium', format: zodOutputFormat(schema) },
          messages,
        });
        if (res.stop_reason === 'refusal') throw new AiError('The model declined this request');
        if (res.stop_reason === 'max_tokens') throw new AiError('Model output was cut off');
        if (res.parsed_output == null) throw new AiError('Model output did not match the schema');
        return res.parsed_output as z.infer<T>;
      } catch (e) {
        if (
          e instanceof Anthropic.APIError &&
          e.status !== undefined &&
          e.status < 500 &&
          e.status !== 429
        ) {
          throw new AiError(`Claude API error ${e.status}: ${e.message}`, e);
        }
        lastError = e;
        const retryNote = `Your previous attempt failed: ${String((e as Error).message)}. Return valid JSON for the schema.`;
        messages = [
          {
            role: 'user',
            content:
              typeof content === 'string'
                ? `${content}\n\n${retryNote}`
                : [...content, { type: 'text', text: retryNote }],
          },
        ];
      }
    }
    throw lastError instanceof AiError ? lastError : new AiError('AI request failed', lastError);
  }

  const fill = (name: Parameters<typeof loadPrompt>[0], vars: Record<string, string>) =>
    fillTemplate(loadPrompt(name), vars);

  return {
    model,
    canInterview: true,
    extractBlueprint: (i: ExtractInput) =>
      structured(
        fill('extract-blueprint', {
          name: i.name,
          projectType: i.projectType,
          expertise: i.expertise,
          existing: i.existing ?? 'No — new idea',
          urls: i.urls.join(', ') || 'none',
          inspiration: i.inspiration ?? 'none',
          ideaText: i.ideaText,
        }),
        ExtractionSchema,
      ),
    analyzeInput: (i: AnalyzeInput) => {
      const text = fill('analyze-input', {
        language: LANG[i.language],
        projectType: i.projectType,
        typeSource: i.typeSource,
        projectName: i.projectName || '(none yet)',
        messages: i.messages.map((m, n) => `[${n + 1}] ${m}`).join('\n\n'),
        references: i.references.map((r) => `### ${r.label}\n${r.text}`).join('\n\n') || 'none',
        confirmed: i.confirmed.join('\n') || 'none',
      });
      const images: Anthropic.ContentBlockParam[] = i.images.map((img) => ({
        type: 'image',
        source: { type: 'base64', media_type: img.mime as 'image/png', data: img.base64 },
      }));
      return structured(
        images.length ? [{ type: 'text', text }, ...images] : text,
        AnalyzeOutputSchema,
      );
    },
    interpretAnswer: (i: InterpretInput) =>
      structured(
        fill('interpret-answer', {
          section: i.section,
          mapsTo: i.mapsTo ?? 'none',
          question: i.question,
          answer: i.answer,
          blueprint: JSON.stringify(i.blueprint),
        }),
        InterpretOutputSchema,
      ),
    tailorQuestion: (i: TailorInput) =>
      structured(
        fill('tailor-question', {
          expertise: i.expertise,
          blueprint: JSON.stringify(i.blueprint),
          question: i.question.text,
          answerType: i.question.answerType,
          options: i.question.options.join(', ') || 'none',
          recommended: i.question.recommended.value,
        }),
        TailorOutputSchema,
      ),
    grillRound: (i: GrillRoundInput) =>
      structured(
        fill('grill-round', {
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
        }),
        GrillRoundOutputSchema,
      ),
    techQuestion: (i: TechQuestionInput) =>
      structured(
        fill('tech-question', {
          language: LANG[i.language],
          level: i.level,
          product: i.product,
          answers: i.answers.map((a) => `- ${a.question} → ${a.answer}`).join('\n') || 'none yet',
          candidates: i.candidates.join(', '),
        }),
        TechQuestionOutputSchema,
      ),
    proposeStructure: (i: ProposeStructureInput) =>
      structured(
        fill('propose-structure', { language: LANG[i.language], ...structureVars(i) }),
        StructureProposalSchema,
      ),
  };
}
