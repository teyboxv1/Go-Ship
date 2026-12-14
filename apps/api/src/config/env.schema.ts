import { z } from 'zod';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** An exact origin: scheme, host and optional port; no path, query or trailing slash. */
function isExactOrigin(value: string): boolean {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

const originList = z
  .string()
  .default('')
  .transform((raw) =>
    raw
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0),
  )
  .pipe(
    z.array(
      z.string().refine(isExactOrigin, {
        error: 'must list exact origins such as https://example.com (no path or trailing slash)',
      }),
    ),
  );

const flag = z.enum(['true', 'false'], { error: 'must be "true" or "false"' });

/** Environment variables of the API process (api plan §6.3). Unknown variables are ignored. */
export const envSchema = z
  .object({
    API_PROFILE: z.enum(['public'], { error: 'must be "public" (the only profile in this build)' }),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3100),
    HOST: z.string().min(1).default('0.0.0.0'),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    CORS_ORIGINS: originList,
    CLIENT_IP_HEADER: z
      .string()
      .regex(/^[a-z0-9-]+$/, { error: 'must be a lower-case header name' })
      .optional(),
    OPENAPI_ENABLED: flag.optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (env.CORS_ORIGINS.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'is required in production',
      });
    }
    if (env.CLIENT_IP_HEADER === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['CLIENT_IP_HEADER'],
        message: 'is required in production',
      });
    }
  });

export type ApiEnv = z.output<typeof envSchema>;
