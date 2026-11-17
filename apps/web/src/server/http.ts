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
    return errorResponse(e);
  }
}

interface FileResult {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

/** Runs a service call that returns a file and sends it as a download. */
export async function handleFile(fn: () => FileResult | Promise<FileResult>) {
  try {
    const f = await fn();
    const ascii = f.filename.replace(/[^ -~]|"/g, '_');
    return new Response(new Blob([f.bytes as BlobPart], { type: f.contentType }), {
      headers: {
        'content-type': f.contentType,
        'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
        'cache-control': 'no-store',
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

function errorResponse(e: unknown) {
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
