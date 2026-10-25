import { AiError, type AiClient } from './types';

export const AI_NOT_CONFIGURED_MESSAGE =
  'AI is not configured. Go Ship needs AI: set ANTHROPIC_API_KEY (or GO_SHIP_AI_PROVIDER=host when used from Claude through MCP) and restart.';

/** Raised when Go Ship runs without an AI provider — it never falls back to fake output. */
export class AiNotConfiguredError extends AiError {
  constructor() {
    super(AI_NOT_CONFIGURED_MESSAGE);
    this.name = 'AiNotConfiguredError';
  }
}

export const isAiNotConfigured = (e: unknown): e is AiNotConfiguredError =>
  e instanceof AiNotConfiguredError;

/** Every AI task fails with a clear setup message. `canInterview` is true so nothing silently falls back. */
export function createUnconfiguredAiClient(): AiClient {
  const fail = async (): Promise<never> => {
    throw new AiNotConfiguredError();
  };
  return new Proxy({ model: 'none', canInterview: true } as AiClient, {
    get: (target, prop) => (prop in target ? target[prop as keyof AiClient] : fail),
  });
}
