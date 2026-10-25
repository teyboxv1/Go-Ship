import type { BuildSpecAiOutput, BuildSpecContent } from '@go-ship/schemas';
import { canonicalName, roleKey } from './role-match';

const clean = (s: string) => s.trim();

/** "Order details", "orders/:id", " /Menu " → "/order-details", "/orders/:id", "/menu". */
export function normalizeRoute(route: string, name: string): string {
  const raw = clean(route) || name;
  const path = raw
    .replace(/^https?:\/\/[^/]+/i, '')
    .split('/')
    .map((seg) =>
      seg.startsWith(':') || seg.startsWith('[') ? seg : seg.toLowerCase().replace(/\s+/g, '-'),
    )
    .join('/');
  return `/${path.replace(/^\/+/, '')}`.replace(/\/+$/, '') || '/';
}

/**
 * Turns the AI's build spec into a valid one instead of rejecting it for small slips:
 * routes get a leading "/", rule ids become R1…Rn, counts are clamped, empty items dropped,
 * and journey roles / rule screens are mapped to the exact names the prompt uses.
 */
export function normalizeBuildSpec(
  raw: BuildSpecAiOutput,
  journeyRoles: string[],
): BuildSpecContent {
  const entities = raw.entities
    .filter((e) => clean(e.name))
    .map((e) => {
      const fields = e.fields.filter((f) => clean(f.name));
      return {
        ...e,
        name: clean(e.name),
        fields: fields.length
          ? fields.map((f) => ({ ...f, type: clean(f.type) || 'string' }))
          : [{ name: 'id', type: 'string', notes: '' }],
        sampleCount: Math.min(
          200,
          Math.max(0, Math.round(Number.isFinite(e.sampleCount) ? e.sampleCount : 0)),
        ),
      };
    });
  const usedRoutes = new Set<string>();
  const screens = raw.screens
    .filter((s) => clean(s.name))
    .map((s) => {
      let route = normalizeRoute(s.route, s.name);
      for (let n = 2; usedRoutes.has(route); n++) route = `${normalizeRoute(s.route, s.name)}-${n}`;
      usedRoutes.add(route);
      return {
        ...s,
        name: clean(s.name),
        route,
        journeys: [...new Set(s.journeys.map((j) => canonicalName(j, journeyRoles)))],
      };
    });
  const screenNames = screens.map((s) => s.name);
  const screenByKey = (n: string) =>
    screenNames.find((s) => s.toLowerCase() === n.trim().toLowerCase()) ??
    screenNames.find((s) => roleKey(s) === roleKey(n)) ??
    n.trim();
  const rules = raw.rules
    .filter((r) => clean(r.then))
    .map((r, i) => ({ ...r, id: `R${i + 1}`, screens: [...new Set(r.screens.map(screenByKey))] }));
  return {
    entities,
    roles: raw.roles.filter((r) => clean(r.name)).map((r) => ({ ...r, name: clean(r.name) })),
    screens,
    rules,
  };
}
