import 'server-only';

export type IdParams = { params: Promise<{ id: string }> };

/** Reads a JSON body; invalid JSON becomes null so the service returns a VALIDATION error. */
export const jsonBody = async (req: Request): Promise<Record<string, unknown>> =>
  ((await req.json().catch(() => null)) as Record<string, unknown> | null) ?? {};
