import type { ErrorIssue } from './error-body';

/** Thrown by `ZodPipe` when a request part fails its schema; the filter maps it to 400. */
export class RequestValidationError extends Error {
  constructor(readonly issues: readonly ErrorIssue[]) {
    super('Request validation failed');
    this.name = 'RequestValidationError';
  }
}
