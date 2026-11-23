import type { ProjectSnapshot } from '@go-ship/schemas';
import { isRouterFile, routerPaths } from './router-config';
import { codeFiles } from './text';

export interface DetectedRoute {
  route: string;
  file: string;
}

const APP_PAGE = /(?:^|\/)app\/((?:[^/]+\/)*)page\.(?:t|j)sx?$/;
const PAGES_DIR = /(?:^|\/)pages\/(.+)\.(?:t|j)sx?$/;

const clean = (r: string) => `/${r.replace(/^\/+|\/+$/g, '')}`;

function frameworkOf(s: ProjectSnapshot): string {
  const deps = s.dependencies;
  if (deps.next) return 'Next.js';
  if (deps['react-router-dom'] || deps['react-router']) return 'React Router';
  if (deps.vue) return 'Vue';
  if (deps.svelte) return 'Svelte';
  if (deps.react) return 'React';
  return s.files.some((f) => f.path.endsWith('.html')) ? 'HTML' : 'Unknown';
}

/**
 * Routes of the built app: Next.js (app + pages), React Router / Vue Router configs (nested
 * routes joined to their parents), static HTML pages. `pages/*.tsx` are routes only in Next.js
 * (or an app with no router at all): in a React Router app they are screens the router registers.
 */
export function detectRoutes(s: ProjectSnapshot): { framework: string; routes: DetectedRoute[] } {
  const routes = new Map<string, DetectedRoute>();
  const add = (route: string, file: string) =>
    routes.has(route) || routes.set(route, { route, file });
  const framework = frameworkOf(s);
  const routerFiles = codeFiles(s).filter((f) => isRouterFile(f.content));
  const pagesAreRoutes =
    framework === 'Next.js' ||
    (!routerFiles.length && framework !== 'React Router' && framework !== 'Vue');
  for (const f of s.files) {
    const app = f.path.match(APP_PAGE);
    if (app) {
      const segs = (app[1] ?? '')
        .split('/')
        .filter((x) => x && !/^\(.*\)$/.test(x) && !x.startsWith('@'));
      add(clean(segs.map((x) => x.replace(/^\[\.*(.+?)\]$/, ':$1')).join('/')), f.path);
      continue;
    }
    const pages = pagesAreRoutes && f.path.match(PAGES_DIR);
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
  for (const f of routerFiles) for (const r of routerPaths(f.content)) add(clean(r), f.path);
  return { framework, routes: [...routes.values()].sort((a, b) => a.route.localeCompare(b.route)) };
}

/** Is there a link to this route somewhere (href / to / router.push / nav config)? */
export function isLinked(s: ProjectSnapshot, route: string): boolean {
  if (route === '/' || route.includes(':')) return true;
  const esc = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `(href|to|push|navigate|replace|path|url)\\s*[:=(]\\s*\\{?\\s*["'\`]${esc}["'\`/?#]`,
  );
  // Inside a nested layout a link may name only the last segment (`to="products"` under /admin).
  const last = route
    .split('/')
    .pop()!
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const relative =
    route.split('/').length > 2
      ? new RegExp(`\\b(to|navigate)\\s*[:=(]\\s*\\{?\\s*["'\`](\\./)?${last}["'\`]`)
      : null;
  return codeFiles(s).some((f) => re.test(f.content) || (!!relative && relative.test(f.content)));
}
