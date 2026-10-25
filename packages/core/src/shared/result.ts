export type DomainErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'INVALID_STATE'
  | 'AI_FAILURE'
  /** Host mode: the calling assistant must answer an AI prompt, then repeat the call. */
  | 'AI_HOST_REQUIRED'
  | 'CONFLICT'
  | 'UNAUTHORIZED'
  | 'AI_NOT_CONFIGURED';

/** Typed error used by core and services; mapped to HTTP/MCP errors only at the edges. */
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export const isDomainError = (e: unknown): e is DomainError => e instanceof DomainError;
