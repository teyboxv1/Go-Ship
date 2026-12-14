import { HttpException } from '@nestjs/common';
import { type ErrorBody, errorBody } from './error-body';
import { asDomainError, domainStatus } from './domain-status';
import { RequestValidationError } from './request-validation.error';

/** Client errors that Nest or Fastify raise, with fixed messages (never the raw error text). */
const CLIENT_ERRORS: Readonly<Record<number, readonly [string, string]>> = {
  400: ['BAD_REQUEST', 'The request could not be read.'],
  401: ['UNAUTHORIZED', 'Authentication is required.'],
  403: ['FORBIDDEN', 'This request is not allowed.'],
  404: ['NOT_FOUND', 'Not found.'],
  405: ['METHOD_NOT_ALLOWED', 'Method not allowed.'],
  413: ['PAYLOAD_TOO_LARGE', 'The request body is too large.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Send the request body as application/json.'],
  429: ['RATE_LIMITED', 'Too many requests. Please try again later.'],
};

export interface ErrorResponse {
  readonly status: number;
  readonly body: ErrorBody;
}

/** The HTTP status Nest (HttpException) or Fastify (statusCode on its errors) attached. */
function attachedStatus(error: unknown): number | null {
  if (error instanceof HttpException) return error.getStatus();
  if (typeof error === 'object' && error !== null && 'statusCode' in error) {
    const status = error.statusCode;
    if (typeof status === 'number' && status >= 400 && status < 600) return status;
  }
  return null;
}

/** Maps anything thrown while handling a request to a status and a safe error body. */
export function toErrorResponse(error: unknown, requestId: string): ErrorResponse {
  if (error instanceof RequestValidationError) {
    const body = errorBody('VALIDATION', 'The request is invalid.', { issues: error.issues });
    return { status: 400, body };
  }
  const domain = asDomainError(error);
  if (domain)
    return { status: domainStatus(domain.code), body: errorBody(domain.code, domain.message) };

  const status = attachedStatus(error);
  if (status !== null && status < 500) {
    const [code, message] =
      CLIENT_ERRORS[status] ?? (['BAD_REQUEST', 'The request could not be processed.'] as const);
    return { status, body: errorBody(code, message) };
  }
  const message = 'Something went wrong. Please try again.';
  return { status: 500, body: errorBody('INTERNAL', message, { requestId }) };
}
