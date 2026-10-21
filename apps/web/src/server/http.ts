import 'server-only';
import { isDomainError } from '@go-ship/services';
import { NextResponse } from 'next/server';

const STATUS = {
  VALIDATION: 400,
  NOT_FOUND: 404,
  INVALID_STATE: 409,
  CONFLICT: 409,
  AI_FAILURE: 502,
} as const;

/** Runs a service call and maps the result/error to an HTTP response. */
export async function handle(fn: () => unknown, okStatus = 200) {
  try {
    return NextResponse.json(await fn(), { status: okStatus });
  } catch (e) {
    if (isDomainError(e)) {
      return NextResponse.json(
        { error: { code: e.code, message: e.message, details: e.details } },
        { status: STATUS[e.code] },
      );
    }
    console.error(e);
    return NextResponse.json(
      { error: { code: 'INTERNAL', message: 'Something went wrong' } },
      { status: 500 },
    );
  }
}
