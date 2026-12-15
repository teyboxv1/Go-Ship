import { randomUUID } from 'node:crypto';
import type { ApiConfig } from './config/api-config';
import { type LogStream, loggerOptions } from './common/logging/logger-options';

/** Largest accepted request body. The public API takes only small JSON forms. */
export const BODY_LIMIT_BYTES = 4096;

/** Fastify server options: small bodies, no proxy trust, our own request ids, pino logging. */
export function fastifyOptions(config: ApiConfig, logStream?: LogStream) {
  return {
    bodyLimit: BODY_LIMIT_BYTES,
    // Client IPs come only from the configured CLIENT_IP_HEADER (M5), never X-Forwarded-For.
    trustProxy: false,
    // Incoming x-request-id headers are ignored: ids are generated here and returned.
    requestIdHeader: false as const,
    genReqId: () => randomUUID(),
    return503OnClosing: true,
    logger: loggerOptions(config.logLevel, logStream),
  };
}
