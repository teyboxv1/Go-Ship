/* Route paths from React Router / Vue Router code, with nested routes resolved against parents. */

const SEGMENT = /^(\/[^\s]*|[a-z][\w-]*(?:\/[\w:-]*)*)$/;

/** `/admin` + `products` → `/admin/products`; an absolute child keeps its own path. */
const join = (parents: (string | null)[], path: string) => {
  if (path.startsWith('/')) return path;
  const base = parents.filter((p): p is string => !!p).reduce((a, p) => joinTwo(a, p), '');
  return joinTwo(base, path);
};
const joinTwo = (a: string, b: string) =>
  b.startsWith('/') ? b : `${a.replace(/\/+$/, '')}/${b}`.replace(/\/{2,}/g, '/');

/** End of a JSX tag starting at `from` (skips `{…}` attribute values); -1 when unclosed. */
function tagEnd(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '>' && depth === 0) return i;
  }
  return -1;
}

/** `<Route path="admin"><Route path="products" /></Route>` → `/admin`, `/admin/products`. */
function jsxRoutes(text: string): string[] {
  const out: string[] = [];
  const stack: (string | null)[] = [];
  for (const m of text.matchAll(/<Route\b|<\/Route\s*>/g)) {
    if (m[0].startsWith('</')) {
      stack.pop();
      continue;
    }
    const end = tagEnd(text, m.index + m[0].length);
    if (end < 0) continue;
    const tag = text.slice(m.index, end + 1);
    const path = /\spath\s*=\s*\{?\s*["'`]([^"'`]*)["'`]/.exec(tag)?.[1] ?? null;
    const own = path !== null && SEGMENT.test(path) ? path : null;
    if (own) out.push(join(stack, own));
    if (!tag.endsWith('/>')) stack.push(own);
  }
  return out;
}

/** `{ path: '/admin', children: [{ path: 'products' }] }` → `/admin`, `/admin/products`. */
function objectRoutes(text: string): string[] {
  const out: string[] = [];
  const frames: (string | null)[] = [];
  const re = /[{}]|\bpath\s*:\s*["'`]([^"'`]*)["'`]/g;
  for (const m of text.matchAll(re)) {
    if (m[0] === '{') frames.push(null);
    else if (m[0] === '}') frames.pop();
    else if (m[1] !== undefined && SEGMENT.test(m[1])) {
      out.push(join(frames.slice(0, -1), m[1]));
      if (frames.length) frames[frames.length - 1] = m[1];
    }
  }
  return out;
}

/** Every route path a router file declares, nested children joined to their parents. */
export function routerPaths(text: string): string[] {
  return [...jsxRoutes(text), ...objectRoutes(text)];
}

/** Does this file declare routes (a router config, not just a link)? */
export const isRouterFile = (text: string) =>
  /<Route\b|createBrowserRouter|createHashRouter|createRouter|useRoutes|routes\s*[:=]/.test(text);
