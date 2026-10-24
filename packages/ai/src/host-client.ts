import { createHash } from 'node:crypto';
import { z } from 'zod';
import { createPromptClient, type PromptRequest } from './prompt-client';
import { AiError, type AiClient } from './types';

/**
 * Host mode (MCP only): the assistant that is calling Go Ship's tools does the AI work — no API key.
 * A task first throws this request (prompt + JSON schema); the assistant answers with
 * provide_ai_result, then repeats its call, which now finds the stored answer.
 */
export class HostAiRequest extends Error {
  constructor(
    readonly requestId: string,
    readonly task: string,
    readonly prompt: string,
    readonly jsonSchema: unknown,
  ) {
    super(`This step needs an AI answer (task "${task}")`);
    this.name = 'HostAiRequest';
  }
}

export const isHostAiRequest = (e: unknown): e is HostAiRequest => e instanceof HostAiRequest;

interface Slot {
  schema: z.ZodType;
  result?: unknown;
}

export interface HostAiClient extends AiClient {
  /** Validates and stores the assistant's answer for a pending request. */
  provideResult(requestId: string, result: unknown): { task: string };
}

export function createHostAiClient(): HostAiClient {
  const slots = new Map<string, Slot & { task: string }>();

  async function run<T extends z.ZodType>(req: PromptRequest<T>): Promise<z.infer<T>> {
    const id = createHash('sha256').update(`${req.task}\n${req.text}`).digest('hex').slice(0, 16);
    const slot = slots.get(id);
    if (slot?.result !== undefined) {
      slots.delete(id); // one answer per request; a changed context gets a new id
      return slot.result as z.infer<T>;
    }
    slots.set(id, { schema: req.schema, task: req.task });
    const note = req.images.length
      ? `\n\n(${req.images.length} attached image(s) are not shown in host mode: ${req.images.map((i) => i.name).join(', ')}.)`
      : '';
    throw new HostAiRequest(id, req.task, req.text + note, z.toJSONSchema(req.schema));
  }

  const client = createPromptClient('host', run) as HostAiClient;
  client.provideResult = (requestId, result) => {
    const slot = slots.get(requestId);
    if (!slot)
      throw new AiError(
        `Unknown or already used AI request "${requestId}" — repeat the original call`,
      );
    const parsed = slot.schema.safeParse(result);
    if (!parsed.success)
      throw new AiError(
        `The result does not match the schema: ${parsed.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join('.') || 'result'}: ${i.message}`)
          .join('; ')}`,
      );
    slots.set(requestId, { ...slot, result: parsed.data });
    return { task: slot.task };
  };
  return client;
}
