import { WAITLIST_ERROR, WaitlistRegisterRequestSchema } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { RequestValidationError } from './request-validation.error';
import { ZodPipe } from './zod.pipe';

const pipe = new ZodPipe(z.strictObject({ n: z.number({ error: 'n_number' }) }, { error: 'body' }));

function issuesOf(run: () => unknown) {
  try {
    run();
  } catch (error) {
    if (error instanceof RequestValidationError) return error.issues;
    throw error;
  }
  throw new Error('expected a RequestValidationError');
}

describe('ZodPipe', () => {
  it('returns the parsed value', () => {
    expect(pipe.transform({ n: 1 })).toEqual({ n: 1 });
  });

  it('reports each failed field with its path and stable code', () => {
    expect(issuesOf(() => pipe.transform({ n: 'x' }))).toEqual([{ path: 'n', code: 'n_number' }]);
  });

  it('carries the stable error codes of @go-ship/schemas request schemas', () => {
    const issues = issuesOf(() =>
      new ZodPipe(WaitlistRegisterRequestSchema).transform({ extra: 1 }),
    );
    const codes = issues.map((issue) => issue.code);
    const known: readonly string[] = Object.values(WAITLIST_ERROR);
    expect(codes.length).toBeGreaterThan(0);
    for (const code of codes) expect(known).toContain(code);
  });

  it('rejects a missing body', () => {
    expect(issuesOf(() => pipe.transform(undefined))).toEqual([{ path: '', code: 'body' }]);
  });
});
