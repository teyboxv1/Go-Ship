import { htmlToText } from './html-to-text';
import { assertPublicUrl, UnsafeUrlError } from './url-guard';

export const MAX_PAGE_BYTES = 2 * 1024 * 1024;
export const MAX_CONTENT_CHARS = 20_000;

export type UrlFetchResult =
  | { status: 'ok'; title: string | null; excerpt: string; content: string }
  | { status: 'failed'; error: string };

/** Fetches a public page and returns its readable text. Never throws — failures become a warning. */
export async function fetchUrl(raw: string, timeoutMs = 8_000): Promise<UrlFetchResult> {
  try {
    let url = await assertPublicUrl(raw);
    let res: Response | undefined;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'user-agent': 'GoShipBot/0.1 (+requirements analysis)',
          accept: 'text/html,text/plain;q=0.9,*/*;q=0.5',
        },
      });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!next) break;
      url = await assertPublicUrl(new URL(next, url).href); // re-check every redirect target
    }
    if (!res || !res.ok)
      return { status: 'failed', error: `The page answered with HTTP ${res?.status ?? '?'}` };
    const type = res.headers.get('content-type') ?? '';
    if (!/text\/html|text\/plain|application\/xhtml/.test(type)) {
      return { status: 'failed', error: 'This link is not a web page we can read' };
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_PAGE_BYTES)
      return { status: 'failed', error: 'The page is too large to analyze' };
    const body = new TextDecoder().decode(buf);
    const { title, text } = type.includes('html') ? htmlToText(body) : { title: null, text: body };
    if (!text.trim())
      return {
        status: 'failed',
        error: 'No readable text on this page (it may need JavaScript or a sign-in)',
      };
    const content = text.slice(0, MAX_CONTENT_CHARS);
    return { status: 'ok', title, excerpt: content.slice(0, 280), content };
  } catch (e) {
    if (e instanceof UnsafeUrlError) return { status: 'failed', error: e.message };
    if ((e as Error).name === 'TimeoutError')
      return { status: 'failed', error: 'The page took too long to respond' };
    return { status: 'failed', error: 'The page could not be reached' };
  }
}
