import { z } from 'zod';

/** One failed field. `code` is the schema's stable error code (its issue message). */
export const ErrorIssueSchema = z.object({ path: z.string(), code: z.string() });

/** The body of every error response (same shape as apps/web, plus optional issues). */
export const ErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    issues: z.array(ErrorIssueSchema).optional(),
    requestId: z.string().optional(),
  }),
});

export type ErrorIssue = z.output<typeof ErrorIssueSchema>;
export type ErrorBody = z.output<typeof ErrorBodySchema>;

export function errorBody(
  code: string,
  message: string,
  extra: { issues?: readonly ErrorIssue[]; requestId?: string } = {},
): ErrorBody {
  return {
    error: {
      code,
      message,
      ...(extra.issues ? { issues: [...extra.issues] } : {}),
      ...(extra.requestId ? { requestId: extra.requestId } : {}),
    },
  };
}
