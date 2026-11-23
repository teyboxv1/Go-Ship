/** An error with the HTTP status and a short code the screens can show a message for. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Postgres error codes → status + code the frontend understands (never raw database text). */
const PG: Record<string, [number, string, string]> = {
  '23505': [409, 'already_exists', 'This already exists.'],
  '23P01': [409, 'overlaps', 'This time is already taken.'],
  '23514': [422, 'rule_broken', 'A value is outside what is allowed.'],
  '23503': [422, 'missing_link', 'Something this refers to does not exist.'],
  '23502': [422, 'missing_value', 'A required value is missing.'],
  '22P02': [422, 'invalid_value', 'A value has the wrong format.'],
};

/** The Postgres code, also when a library wrapped the error (Drizzle puts it in `cause`). */
function pgCode(err: unknown): string | null {
  let e = err as { code?: unknown; cause?: unknown } | undefined;
  for (let depth = 0; e && depth < 4; depth++) {
    if (typeof e.code === 'string' && PG[e.code]) return e.code;
    e = e.cause as typeof e;
  }
  return null;
}

export function toResponse(err: unknown): { status: number; body: Record<string, unknown> } {
  if (err instanceof HttpError)
    return { status: err.status, body: { code: err.code, message: err.message } };
  if ((err as { name?: string })?.name === 'ZodError')
    return {
      status: 422,
      body: {
        code: 'invalid_input',
        message: 'Some fields are missing or not allowed.',
        issues: (err as { issues?: unknown }).issues,
      },
    };
  const code = pgCode(err);
  if (code) {
    const [status, c, message] = PG[code]!;
    return { status, body: { code: c, message } };
  }
  console.error(err);
  return {
    status: 500,
    body: { code: 'internal', message: 'Something went wrong. Please try again.' },
  };
}
