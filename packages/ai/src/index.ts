import { createAnthropicClient } from './anthropic-client';
import { createFakeAiClient } from './fake-client';
import type { AiClient } from './types';

export * from './types';
export { createAnthropicClient, createFakeAiClient };

/** Chooses the provider from env: GO_SHIP_AI_PROVIDER = "anthropic" | "fake" (default). */
export function createAiClientFromEnv(env: NodeJS.ProcessEnv = process.env): AiClient {
  return env.GO_SHIP_AI_PROVIDER === 'anthropic'
    ? createAnthropicClient({ model: env.GO_SHIP_MODEL || 'claude-opus-5-5' })
    : createFakeAiClient();
}
