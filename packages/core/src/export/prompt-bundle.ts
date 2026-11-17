import type { FollowUp, GeneratedPrompt } from '@go-ship/schemas';
import type { ZipEntry } from './zip';

/** "Foundation & navigation" → `foundation-navigation`. */
const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'prompt';

const pad = (n: number, total: number) =>
  String(n).padStart(Math.max(2, String(total).length), '0');

/** File name of one build phase: number first so files sort in build order (`01-foundation-navigation.md`). */
export const phaseFileName = (n: number, total: number, title: string) =>
  `${pad(n, total)}-${slug(title)}.md`;

/** Folder (and ZIP) name for a project's prompts: `bean-there-prompts`. */
export const promptFolderName = (projectName: string) => `${slug(projectName)}-prompts`;

/**
 * Every prompt generated for one project, as Markdown files in build order:
 * a README with the order, one numbered file per phase, the full prompt, and any next prompts
 * (follow-ups) in creation order. Each prompt's text is kept exactly as generated.
 */
export function promptBundle(input: {
  projectName: string;
  toolName: string;
  prompt: Pick<GeneratedPrompt, 'markdown' | 'phases' | 'recommended'>;
  followUps: Pick<FollowUp, 'title' | 'prompt' | 'createdAt'>[];
  /**
   * Files the phases rely on (rules file, docs/spec.md, design skill). They sit at their real
   * project paths inside the folder, so copying the folder into the project puts them in place.
   * When missing, docs/spec.md is written from the full prompt so the phases never point at nothing.
   */
  projectFiles?: { path: string; purpose: string; content: string }[];
}): ZipEntry[] {
  const root = promptFolderName(input.projectName);
  const { phases, markdown, recommended } = input.prompt;
  const phaseFiles = phases.map((p, i) => ({
    path: `${root}/${phaseFileName(i + 1, phases.length, p.title)}`,
    title: p.title,
    content: p.markdown,
  }));
  const next = [...input.followUps]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((f, i, all) => ({
      path: `${root}/next-prompts/${phaseFileName(i + 1, all.length, f.title)}`,
      title: f.title,
      content: f.prompt,
    }));
  const name = (p: string) => p.slice(root.length + 1);
  // docs/phases.md would repeat the numbered files, so it is left out.
  const given = (input.projectFiles ?? []).filter((f) => f.path !== 'docs/phases.md');
  const project = given.some((f) => f.path === 'docs/spec.md')
    ? given
    : [
        ...given,
        {
          path: 'docs/spec.md',
          purpose: 'Full product and technical requirements.',
          content: markdown,
        },
      ];
  const projectEntries = project.map((f) => ({ ...f, path: `${root}/${f.path}` }));
  const readme = [
    `# ${input.projectName} — prompts for ${input.toolName}`,
    '',
    recommended === 'full' || !phaseFiles.length
      ? `Paste \`full-prompt.md\` into ${input.toolName} in one go.${phaseFiles.length ? ' The numbered files are the same plan split into phases, if you prefer smaller steps.' : ''}`
      : `Paste the numbered files into ${input.toolName} one at a time, in order. Move on only when a phase's "Done when" checks pass.`,
    '',
    ...(phaseFiles.length
      ? [
          '## Build order',
          ...phaseFiles.map((f, i) => `${i + 1}. \`${name(f.path)}\` — ${f.title}`),
          '',
        ]
      : []),
    '## Before Phase 1',
    `Copy these files into your project at the same paths (or paste them into ${input.toolName}'s project knowledge). Every phase reads them:`,
    ...projectEntries.map((f) => `- \`${name(f.path)}\` — ${f.purpose}`),
    '',
    '## Also included',
    '- `full-prompt.md` — the whole plan in one prompt',
    ...(next.length
      ? [
          '- `next-prompts/` — fixes and changes written after the build, in the order they were made:',
          ...next.map((f) => `  - \`${name(f.path)}\` — ${f.title}`),
        ]
      : []),
    '',
  ].join('\n');
  return [
    { path: `${root}/README.md`, content: readme },
    ...phaseFiles.map(({ path, content }) => ({ path, content })),
    { path: `${root}/full-prompt.md`, content: markdown },
    ...next.map(({ path, content }) => ({ path, content })),
    ...projectEntries.map(({ path, content }) => ({ path, content })),
  ];
}
