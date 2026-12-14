import type { ApiConfig } from './api-config';
import { envSchema } from './env.schema';

/** The configuration is invalid. `problems` names each variable; values are never echoed. */
export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid API configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

const KNOWN_VARIABLES = Object.keys(envSchema.shape);

/** Parses the environment once. Empty strings count as unset, so defaults apply. */
export function loadConfig(source: Readonly<Record<string, string | undefined>>): ApiConfig {
  const picked = Object.fromEntries(
    KNOWN_VARIABLES.map((name) => [name, source[name] === '' ? undefined : source[name]]),
  );
  const parsed = envSchema.safeParse(picked);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`,
      ),
    );
  }
  const env = parsed.data;
  return Object.freeze({
    profile: env.API_PROFILE,
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    host: env.HOST,
    logLevel: env.LOG_LEVEL,
    corsOrigins: Object.freeze([...env.CORS_ORIGINS]),
    clientIpHeader: env.CLIENT_IP_HEADER ?? null,
    openapiEnabled: (env.OPENAPI_ENABLED ?? String(env.NODE_ENV !== 'production')) === 'true',
  });
}
