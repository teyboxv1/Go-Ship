import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import { ExtractionSchema } from '@go-ship/schemas';
import { InterpretOutputSchema, TailorOutputSchema } from './interpret.schema';
import { fillTemplate, loadPrompt } from './template';
import {
  AiError,
  type AiClient,
  type ExtractInput,
  type InterpretInput,
  type TailorInput,
} from './types';

export interface AnthropicClientOptions {
  model?: string;
  apiKey?: string;
}

export function createAnthropicClient(opts: AnthropicClientOptions = {}): AiClient {
  const client = new Anthropic(opts.apiKey ? { apiKey: opts.apiKey } : {});
  const model = opts.model ?? 'claude-opus-5-5';

  async function structured<T extends z.ZodType>(prompt: string, schema: T): Promise<z.infer<T>> {
    let lastError: unknown;
    let content = prompt;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await client.messages.parse({
          model,
          max_tokens: 16000,
          output_config: { effort: 'medium', format: zodOutputFormat(schema) },
          messages: [{ role: 'user', content }],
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
        content = `${prompt}\n\nYour previous attempt failed: ${String((e as Error).message)}. Return valid JSON for the schema.`;
      }
    }
    throw lastError instanceof AiError ? lastError : new AiError('AI request failed', lastError);
  }

  return {
    model,
    extractBlueprint: (i: ExtractInput) =>
      structured(
        fillTemplate(loadPrompt('extract-blueprint'), {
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
    interpretAnswer: (i: InterpretInput) =>
      structured(
        fillTemplate(loadPrompt('interpret-answer'), {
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
        fillTemplate(loadPrompt('tailor-question'), {
          expertise: i.expertise,
          blueprint: JSON.stringify(i.blueprint),
          question: i.question.text,
          answerType: i.question.answerType,
          options: i.question.options.join(', ') || 'none',
          recommended: i.question.recommended.value,
        }),
        TailorOutputSchema,
      ),
  };
}
