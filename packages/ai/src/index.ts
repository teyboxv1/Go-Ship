import { createAnthropicClient } from './anthropic-client';
import { createFakeAiClient } from './fake-client';
import { createUnconfiguredAiClient } from './unconfigured-client';
import { createHostAiClient } from './host-client';
import type { AiClient } from './types';

export * from './types';
export { promptHash } from './template';
export { contractPromptHashes } from './prompt-lineage';
export {
  createHostAiClient,
  HostAiRequest,
  isHostAiRequest,
  type HostAiClient,
} from './host-client';
export { createAnthropicClient };
/** Tests only: deterministic offline stand-in. Never used by the app. */
export { createFakeAiClient };

export {
  AI_NOT_CONFIGURED_MESSAGE,
  AiNotConfiguredError,
  createUnconfiguredAiClient,
  isAiNotConfigured,
} from './unconfigured-client';

/** Go Ship always runs with AI. The offline fake client exists only for automated tests. */
export type AiProvider = 'anthropic' | 'host' | 'none';

/**
 * Provider from env: GO_SHIP_AI_PROVIDER ("anthropic" | "host") wins; otherwise Claude when
 * ANTHROPIC_API_KEY is set; otherwise "none" — every AI task then fails with a setup message.
 * "host" = the MCP client's own assistant does the AI work (no API key; MCP only).
 */
export function aiProviderFromEnv(env: NodeJS.ProcessEnv = process.env): AiProvider {
  const p = env.GO_SHIP_AI_PROVIDER;
  if (p === 'anthropic' || p === 'host') return p;
  return env.ANTHROPIC_API_KEY?.trim() ? 'anthropic' : 'none';
}

export function createAiClientFromEnv(env: NodeJS.ProcessEnv = process.env): AiClient {
  const provider = aiProviderFromEnv(env);
  if (provider === 'anthropic')
    return createAnthropicClient({ model: env.GO_SHIP_MODEL || 'claude-opus-5-5' });
  if (provider === 'host') return createHostAiClient();
  return createUnconfiguredAiClient();
}
