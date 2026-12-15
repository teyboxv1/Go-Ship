import type { LOG_LEVELS } from './env.schema';

/** Validated, frozen configuration. Created once at startup by `loadConfig`. */
export interface ApiConfig {
  readonly profile: 'public';
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly port: number;
  readonly host: string;
  readonly logLevel: (typeof LOG_LEVELS)[number];
  /** Exact origins allowed by CORS. Empty means every cross-origin request is refused. */
  readonly corsOrigins: readonly string[];
  /** The one header a trusted proxy sets to the client IP (used from M5). */
  readonly clientIpHeader: string | null;
  readonly openapiEnabled: boolean;
}
