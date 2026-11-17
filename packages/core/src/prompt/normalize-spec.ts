import type { BuildSpecAiOutput, BuildSpecContent, SpecStructure } from '@go-ship/schemas';
import { canonicalName, roleKey } from './role-match';

const clean = (s: string) => s.trim();
const folderName = (s: string) =>
  (s.trim().split('/').pop() ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * The AI's tailored structure, made safe: unique feature folder names, screens that exist, and
 * extra folders only under the base root, never a base folder again, never more than three.
 */
function normalizeStructure(
  raw: Pick<BuildSpecAiOutput, 'features' | 'extraFolders'>,
  /** Each kept screen with the feature folder the AI gave it. */
  owned: { name: string; feature: string }[],
  baseFolders: string[],
): SpecStructure | undefined {
  const tagged = owned.filter((s) => folderName(s.feature));
  if (!raw.features && !raw.extraFolders && !tagged.length) return undefined;
  // "folder: purpose" (also "folder — purpose" / "folder - purpose").
  const pair = (s: string) => {
    const [name = '', ...rest] = s.split(/\s*(?::|—|\s-\s)\s*/);
    return { name: name.replace(/`/g, ''), purpose: clean(rest.join(': ')) };
  };
  const purposes = new Map<string, string>();
  for (const f of (raw.features ?? []).map(pair)) {
    const folder = folderName(f.name);
    if (folder && !purposes.has(folder)) purposes.set(folder, f.purpose);
  }
  // A folder a screen names but the list forgot still exists.
  for (const s of tagged)
    if (!purposes.has(folderName(s.feature))) purposes.set(folderName(s.feature), '');
  const features = [...purposes]
    .map(([folder, purpose]) => ({
      folder,
      purpose,
      screens: tagged.filter((s) => folderName(s.feature) === folder).map((s) => s.name),
    }))
    .slice(0, 8);
  const base = new Set(baseFolders.map((p) => p.split('/{')[0]));
  const root = baseFolders[0]?.split('/')[0] ?? 'src';
  const extraFolders = (raw.extraFolders ?? [])
    .map(pair)
    .map((e) => ({
      path: clean(e.name)
        .replace(/^\.?\//, '')
        .replace(/\/+$/, ''),
      purpose: e.purpose,
    }))
    .filter(
      (e) =>
        e.path.startsWith(`${root}/`) &&
        !e.path.includes('..') &&
        !/[{}*<>]/.test(e.path) &&
        !base.has(e.path),
    )
    .slice(0, 3);
  return { features, extraFolders };
}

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
  /** Base folder paths of the stack (extra folders must not repeat them). */
  baseFolders: string[] = [],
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
  const rawScreens = raw.screens.filter((s) => clean(s.name));
  const screens = rawScreens.map(({ feature: _feature, ...s }) => {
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
    structure: normalizeStructure(
      raw,
      rawScreens.map((s) => ({ name: clean(s.name), feature: s.feature ?? '' })),
      baseFolders,
    ),
  };
}
