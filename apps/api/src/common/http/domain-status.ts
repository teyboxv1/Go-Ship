/** DomainError code → HTTP status. The same table as apps/web/src/server/http.ts. */
const STATUS: Readonly<Record<string, number>> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  CONFLICT: 409,
  AI_FAILURE: 502,
  AI_NOT_CONFIGURED: 503,
  AI_HOST_REQUIRED: 501,
};

export interface DomainErrorLike {
  readonly code: string;
  readonly message: string;
}

/**
 * Recognises a `DomainError` by shape. apps/api's shared code may not import @go-ship/core
 * (api plan §4.1), so it cannot use `instanceof`; `domain-status.test.ts` checks the real class.
 */
export function asDomainError(error: unknown): DomainErrorLike | null {
  if (!(error instanceof Error) || error.name !== 'DomainError') return null;
  if (!('code' in error) || typeof error.code !== 'string') return null;
  return { code: error.code, message: error.message };
}

export const domainStatus = (code: string): number => STATUS[code] ?? 400;
