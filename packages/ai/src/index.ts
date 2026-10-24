import { createAnthropicClient } from './anthropic-client';
import { createFakeAiClient } from './fake-client';
import { createHostAiClient } from './host-client';
import type { AiClient } from './types';

export * from './types';
export {
  createHostAiClient,
  HostAiRequest,
  isHostAiRequest,
  type HostAiClient,
} from './host-client';
export { createAnthropicClient, createFakeAiClient };

export type AiProvider = 'anthropic' | 'host' | 'fake';

/**
 * Provider from env. GO_SHIP_AI_PROVIDER wins when set ("anthropic" | "host" | "fake");
 * otherwise real Claude whenever ANTHROPIC_API_KEY is present, else the offline demo.
 * "host" = the MCP client's own assistant does the AI work (no API key; MCP only).
 */
export function aiProviderFromEnv(env: NodeJS.ProcessEnv = process.env): AiProvider {
  const p = env.GO_SHIP_AI_PROVIDER;
  if (p === 'anthropic' || p === 'host' || p === 'fake') return p;
  return env.ANTHROPIC_API_KEY?.trim() ? 'anthropic' : 'fake';
}

export function createAiClientFromEnv(env: NodeJS.ProcessEnv = process.env): AiClient {
  const provider = aiProviderFromEnv(env);
  if (provider === 'anthropic')
    return createAnthropicClient({ model: env.GO_SHIP_MODEL || 'claude-opus-5-5' });
  if (provider === 'host') return createHostAiClient();
  return createFakeAiClient();
}
