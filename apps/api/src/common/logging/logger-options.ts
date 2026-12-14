import type { ApiConfig } from '../../config/api-config';

/** Paths pino replaces with "[redacted]" wherever they appear in a log object. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'headers.authorization',
  'headers.cookie',
  '*.authorization',
  '*.cookie',
  '*.token',
  '*.captchaToken',
  '*.email',
  '*.password',
  '*.secret',
] as const;

interface RequestLike {
  readonly id?: string;
  readonly method?: string;
  readonly url?: string;
}
interface ReplyLike {
  readonly statusCode?: number;
}

/** The path without its query string: queries may carry tokens or emails. */
export const pathOnly = (url: string | undefined): string => (url ?? '').split('?')[0] ?? '';

/** Request/response log fields: no headers, no query string, no client IP. */
export const serializers = {
  req: (req: RequestLike) => ({ id: req.id, method: req.method, path: pathOnly(req.url) }),
  res: (res: ReplyLike) => ({ statusCode: res.statusCode }),
};

export interface LogStream {
  write(line: string): void;
}

/** Fastify's pino options. `stream` lets tests capture log lines. */
export function loggerOptions(level: ApiConfig['logLevel'], stream?: LogStream) {
  return {
    level,
    redact: { paths: [...REDACT_PATHS], censor: '[redacted]' },
    serializers,
    ...(stream ? { stream } : {}),
  };
}
