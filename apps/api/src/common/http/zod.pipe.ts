import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import type { ErrorIssue } from './error-body';
import { RequestValidationError } from './request-validation.error';

function toIssue(issue: z.core.$ZodIssue): ErrorIssue {
  return { path: issue.path.map(String).join('.'), code: issue.message };
}

/** Parses a request part with a Zod schema: the typed value, or a `RequestValidationError`. */
export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const parsed = this.schema.safeParse(value);
    if (parsed.success) return parsed.data;
    throw new RequestValidationError(parsed.error.issues.map(toIssue));
  }
}
