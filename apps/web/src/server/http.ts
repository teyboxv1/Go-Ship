import 'server-only';
import { isDomainError } from '@go-ship/services';
import { NextResponse } from 'next/server';

const STATUS: Record<string, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  CONFLICT: 409,
  AI_FAILURE: 502,
  AI_NOT_CONFIGURED: 503,
  AI_HOST_REQUIRED: 501,
};

/** Runs a service call and maps the result/error to an HTTP response. */
export async function handle(fn: () => unknown, okStatus = 200) {
  try {
    return NextResponse.json(await fn(), { status: okStatus });
  } catch (e) {
    if (isDomainError(e)) {
      return NextResponse.json(
        { error: { code: e.code, message: e.message, details: e.details } },
        { status: STATUS[e.code] ?? 400 },
      );
    }
    console.error(e);
    return NextResponse.json(
      { error: { code: 'INTERNAL', message: 'Something went wrong — please try again' } },
      { status: 500 },
    );
  }
}
