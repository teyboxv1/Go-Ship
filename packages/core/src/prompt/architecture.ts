import type {
  Architecture,
  Blueprint,
  BuildSpecContent,
  FolderRole,
  TechState,
  ToolProfile,
} from '@go-ship/schemas';
import { techStackLine } from './tech-text';

/** The folder structure for this stack (confirmed Tech Stack first, else the tool's own stack). */
export function pickArchitecture(
  list: Architecture[],
  tool: ToolProfile,
  tech: TechState | null | undefined,
): Architecture | null {
  const stack = (techStackLine(tech) ?? tool.preferredStack).toLowerCase();
  return (
    list.find(
      (a) =>
        !a.excludeTools.includes(tool.id) &&
        !a.exclude.some((w) => stack.includes(w)) &&
        a.match.some((w) => stack.includes(w)),
    ) ?? null
  );
}

/** One folder of the project's structure, with its real sub-folders and files filled in. */
export interface StructureFolder {
  path: string;
  role: FolderRole;
  purpose: string;
  optional: boolean;
  /** One sub-folder per feature (`src/features/<feature>`). */
  perFeature: boolean;
  /** Added by the AI for this project (not in the base structure). */
  added: boolean;
  subfolders: { name: string; purpose: string }[];
  files: string[];
}

const words = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** "Menu Item" → `menu-item` / `menu_item` / `menuItem`, as the stack names things. */
export function nameAs(style: Architecture['naming'], s: string): string {
  const w = words(s);
  if (style === 'snake') return w.join('_');
  if (style === 'camel')
    return w.map((x, i) => (i ? x.charAt(0).toUpperCase() + x.slice(1) : x)).join('');
  return w.join('-');
}

const unique = <T extends { name: string }>(xs: T[]) => [
  ...new Map(xs.filter((x) => x.name).map((x) => [x.name, x])).values(),
];

/**
 * The base structure filled in for this project: feature folders from the AI's tailored
 * structure (else the Blueprint sections), one service + mock-data file per entity, and the
 * few extra folders the AI added. Without a spec or Blueprint it is the plain base structure.
 */
export function projectStructure(
  a: Architecture,
  input: { spec?: BuildSpecContent | null; blueprint?: Blueprint | null } = {},
): StructureFolder[] {
  const spec = input.spec ?? null;
  const tailored = spec?.structure?.features ?? [];
  const features = unique(
    tailored.length
      ? tailored.map((f) => ({
          name: nameAs(a.naming, f.folder),
          purpose: f.screens.length ? `${f.purpose} (screens: ${f.screens.join(', ')})` : f.purpose,
        }))
      : (input.blueprint?.modules ?? [])
          .filter((m) => m.status !== 'rejected')
          .map((m) => ({ name: nameAs(a.naming, m.name), purpose: m.name })),
  );
  const entities = [...new Set((spec?.entities ?? []).map((e) => nameAs(a.naming, e.name)))].filter(
    Boolean,
  );
  const base = a.folders.map((f) => {
    const perFeature = f.path.includes('{feature}');
    return {
      path: f.path.split('/{')[0]!,
      role: f.role,
      purpose: f.purpose,
      optional: f.optional,
      perFeature,
      added: false,
      subfolders: perFeature ? features : [],
      files: f.file ? entities.map((e) => f.file!.replace('{entity}', e)) : [],
    };
  });
  const extra = (spec?.structure?.extraFolders ?? []).map((e) => ({
    path: e.path,
    role: 'other' as const,
    purpose: e.purpose,
    optional: true,
    perFeature: false,
    added: true,
    subfolders: [],
    files: [],
  }));
  return [...base, ...extra];
}

/** Folder tree + code rules, as Markdown for prompts and rules files. */
export function architectureText(a: Architecture, folders = projectStructure(a)): string {
  const tick = (s: string) => `\`${s}\``;
  return [
    'Use exactly this folder structure:',
    ...folders.flatMap((f) => [
      `- ${tick(f.perFeature && !f.subfolders.length ? `${f.path}/<feature>/` : `${f.path}/`)} — ${f.purpose}${f.added ? ' (added for this project)' : ''}${f.files.length ? `. Files: ${f.files.map(tick).join(', ')}` : ''}`,
      ...f.subfolders.map((s) => `  - ${tick(`${s.name}/`)} — ${s.purpose}`),
    ]),
    '',
    'Code rules:',
    ...a.rules.map((r) => `- ${r}`),
  ].join('\n');
}
