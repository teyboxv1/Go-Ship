export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new ApiError(
      body?.error?.code ?? 'NETWORK',
      body?.error?.message ?? 'Request failed',
      body?.error?.details,
    );
  return body as T;
}

/** Fetches a file download (ZIP, Markdown); errors come back as the usual JSON error. */
export async function download(url: string): Promise<{ blob: Blob; filename: string }> {
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      body?.error?.code ?? 'NETWORK',
      body?.error?.message ?? 'Download failed',
      body?.error?.details,
    );
  }
  const cd = res.headers.get('content-disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/.exec(cd)?.[1];
  const plain = /filename="([^"]+)"/.exec(cd)?.[1];
  return {
    blob: await res.blob(),
    filename: encoded ? decodeURIComponent(encoded) : (plain ?? 'download'),
  };
}
