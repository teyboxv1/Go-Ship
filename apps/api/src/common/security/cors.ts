import type { NestFastifyApplication } from '@nestjs/platform-fastify';

type CorsOptions = NonNullable<Parameters<NestFastifyApplication['enableCors']>[0]>;

/** True only for an origin listed exactly. A missing Origin header is not a CORS request. */
export function isAllowedOrigin(allowed: ReadonlySet<string>, origin: string | undefined): boolean {
  return origin !== undefined && allowed.has(origin);
}

/** Exact-origin allow-list from config; an empty list refuses every cross-origin request. */
export function corsOptions(origins: readonly string[]): CorsOptions {
  const allowed = new Set(origins);
  return {
    origin: (origin, callback) => callback(null, isAllowedOrigin(allowed, origin)),
    methods: ['GET', 'POST'],
    allowedHeaders: ['content-type'],
    credentials: false,
    maxAge: 600,
  };
}
