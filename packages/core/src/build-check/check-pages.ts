import { pageText } from '../prompt/clean-text';
import type { CheckContext, Draft } from './context';
import { isLinked } from './routes';
import { isMostlyLatin, stem, words } from './text';

const HOME = /^(home|landing|main|start|الرئيسية|الصفحة الرئيسية)$/i;

/** Every Blueprint page should exist as a route (placeholder is fine in Phase 1) and be linked. */
export function checkPages(ctx: CheckContext): {
  findings: Draft[];
  missing: string[];
  unlinked: string[];
} {
  if (ctx.spec?.screens.length && ctx.routes.length) return checkScreens(ctx);
  const pages = ctx.blueprint.pages
    .filter((p) => p.status === 'confirmed')
    .map((p) => pageText(p.text).replace(/\*\*/g, ''));
  if (!pages.length) return { findings: [], missing: [], unlinked: [] };
  if (!ctx.routes.length) {
    return {
      missing: pages,
      unlinked: [],
      findings: [
        {
          category: 'page',
          severity: 'blocker',
          title: 'No pages or routes found',
          detail:
            'Go Ship could not find any routes (Next.js app/ or pages/, React Router, Vue Router or HTML pages). Is this the right folder?',
          evidence: [],
          fix: `Create the app shell with a route for every page: ${pages.join(', ')}.`,
        },
      ],
    };
  }
  const routeWords = ctx.routes.map((r) => ({
    r,
    ws: new Set(words(`${r.route} ${r.file}`).map(stem)),
  }));
  const missing: string[] = [];
  for (const page of pages) {
    const name = page.split(/[—:(]/)[0]!.trim();
    if (HOME.test(name) && ctx.routes.some((r) => r.route === '/')) continue;
    const ws = words(name).map(stem);
    // Arabic (non-Latin) page names cannot be matched to English route names — leave them to the AI review.
    if (!ws.length || !isMostlyLatin(name)) continue;
    if (!routeWords.some(({ ws: rw }) => ws.some((w) => rw.has(w)))) missing.push(name);
  }
  const unlinked = ctx.routes.filter((r) => !isLinked(ctx.snapshot, r.route)).map((r) => r.route);
  const findings: Draft[] = missing.map((page) => ({
    category: 'page',
    severity: 'major',
    title: `Page missing: ${page}`,
    detail: `The Blueprint has a "${page}" page but no matching route was found.`,
    evidence: [],
    fix: `Add a route for the "${page}" page (e.g. \`/${words(page).join('-')}\`) and link it from the main navigation. Placeholder content is fine if a later phase builds it.`,
  }));
  if (unlinked.length) {
    findings.push({
      category: 'page',
      severity: 'minor',
      title: `${unlinked.length} page(s) not linked from anywhere`,
      detail: 'These routes exist but no link, button or navigation item points to them.',
      evidence: unlinked
        .slice(0, 8)
        .map((r) => ({ path: ctx.routes.find((x) => x.route === r)!.file, excerpt: r })),
      fix: `Make these pages reachable from the navigation (or from the screen that leads to them): ${unlinked.join(', ')}.`,
    });
  }
  return { findings, missing, unlinked };
}

const normRoute = (r: string) => r.replace(/\/+$/, '').replace(/\/(:|\[)[^/]*/g, '/:p') || '/';

/** With a build spec, every screen has an exact route: compare routes, not names. */
function checkScreens(ctx: CheckContext): {
  findings: Draft[];
  missing: string[];
  unlinked: string[];
} {
  const built = new Set(ctx.routes.map((r) => normRoute(r.route)));
  const missingScreens = ctx.spec!.screens.filter((sc) => !built.has(normRoute(sc.route)));
  const unlinked = ctx.routes.filter((r) => !isLinked(ctx.snapshot, r.route)).map((r) => r.route);
  const findings: Draft[] = missingScreens.map((sc) => ({
    category: 'page',
    severity: 'major',
    title: `Page missing: ${sc.name}`,
    detail: `The spec has the "${sc.name}" screen at \`${sc.route}\` but that route does not exist.`,
    evidence: [],
    fix: `Add the route \`${sc.route}\` for "${sc.name}" (${sc.purpose}) and link it from the navigation. Placeholder content is fine if a later phase builds it.`,
  }));
  if (unlinked.length) {
    findings.push({
      category: 'page',
      severity: 'minor',
      title: `${unlinked.length} page(s) not linked from anywhere`,
      detail: 'These routes exist but no link, button or navigation item points to them.',
      evidence: unlinked
        .slice(0, 8)
        .map((r) => ({ path: ctx.routes.find((x) => x.route === r)!.file, excerpt: r })),
      fix: `Make these pages reachable from the navigation (or from the screen that leads to them): ${unlinked.join(', ')}.`,
    });
  }
  return { findings, missing: missingScreens.map((sc) => sc.name), unlinked };
}
