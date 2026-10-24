import type { ProjectSnapshot } from '@go-ship/schemas';
import { codeFiles } from './text';

export interface DetectedRoute {
  route: string;
  file: string;
}

const APP_PAGE = /(?:^|\/)app\/((?:[^/]+\/)*)page\.(?:t|j)sx?$/;
const PAGES_DIR = /(?:^|\/)pages\/(.+)\.(?:t|j)sx?$/;
const ROUTER_PATH =
  /(?:<Route[^>]*\spath|\bpath)\s*[:=]\s*\{?\s*["'`](\/[^"'`\s]*|[a-z][\w-]*(?:\/[\w:-]*)*)["'`]/g;

const clean = (r: string) => `/${r.replace(/^\/+|\/+$/g, '')}`;

/** Routes of the built app: Next.js (app + pages), React Router / Vue Router configs, static HTML pages. */
export function detectRoutes(s: ProjectSnapshot): { framework: string; routes: DetectedRoute[] } {
  const routes = new Map<string, DetectedRoute>();
  const add = (route: string, file: string) =>
    routes.has(route) || routes.set(route, { route, file });
  for (const f of s.files) {
    const app = f.path.match(APP_PAGE);
    if (app) {
      const segs = (app[1] ?? '')
        .split('/')
        .filter((x) => x && !/^\(.*\)$/.test(x) && !x.startsWith('@'));
      add(clean(segs.map((x) => x.replace(/^\[\.*(.+?)\]$/, ':$1')).join('/')), f.path);
      continue;
    }
    const pages = f.path.match(PAGES_DIR);
    if (
      pages &&
      !/^(_app|_document|_error|api\/)/.test(pages[1]!) &&
      !f.path.includes('/components/')
    ) {
      add(clean(pages[1]!.replace(/(^|\/)index$/, '').replace(/\[\.*(.+?)\]/g, ':$1')), f.path);
    }
    if (/\.html?$/.test(f.path) && !f.path.startsWith('public/')) {
      const name = f.path
        .split('/')
        .pop()!
        .replace(/\.html?$/, '');
      add(name === 'index' ? '/' : `/${name}`, f.path);
    }
  }
  for (const f of codeFiles(s)) {
    if (!/Route|createBrowserRouter|createRouter|routes\s*[:=]|path=/.test(f.content)) continue;
    for (const m of f.content.matchAll(ROUTER_PATH)) add(clean(m[1]!), f.path);
  }
  const deps = s.dependencies;
  const framework = deps.next
    ? 'Next.js'
    : deps['react-router-dom'] || deps['react-router']
      ? 'React Router'
      : deps.vue
        ? 'Vue'
        : deps.svelte
          ? 'Svelte'
          : deps.react
            ? 'React'
            : s.files.some((f) => f.path.endsWith('.html'))
              ? 'HTML'
              : 'Unknown';
  return { framework, routes: [...routes.values()].sort((a, b) => a.route.localeCompare(b.route)) };
}

/** Is there a link to this route somewhere (href / to / router.push / nav config)? */
export function isLinked(s: ProjectSnapshot, route: string): boolean {
  if (route === '/' || route.includes(':')) return true;
  const esc = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `(href|to|push|navigate|replace|path|url)\\s*[:=(]\\s*\\{?\\s*["'\`]${esc}["'\`/?#]`,
  );
  return codeFiles(s).some((f) => re.test(f.content));
}
