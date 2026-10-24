import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import { createPromptClient, type PromptRequest } from './prompt-client';
import { AiError, type AiClient } from './types';

export interface AnthropicClientOptions {
  model?: string;
  apiKey?: string;
}

/** Real Claude: structured outputs validated by Zod; one retry with the validation error. */
export function createAnthropicClient(opts: AnthropicClientOptions = {}): AiClient {
  const client = new Anthropic(opts.apiKey ? { apiKey: opts.apiKey } : {});
  const model = opts.model ?? 'claude-opus-5-5';

  async function run<T extends z.ZodType>(req: PromptRequest<T>): Promise<z.infer<T>> {
    const content: string | Anthropic.ContentBlockParam[] = req.images.length
      ? [
          { type: 'text', text: req.text },
          ...req.images.map((img): Anthropic.ContentBlockParam => ({
            type: 'image',
            source: { type: 'base64', media_type: img.mime as 'image/png', data: img.base64 },
          })),
        ]
      : req.text;
    let lastError: unknown;
    let messages: Anthropic.MessageParam[] = [{ role: 'user', content }];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await client.messages.parse({
          model,
          max_tokens: 16000,
          output_config: { effort: 'medium', format: zodOutputFormat(req.schema) },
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

  return createPromptClient(model, run);
}
