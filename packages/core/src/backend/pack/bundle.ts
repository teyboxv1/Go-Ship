import type { ZipEntry } from '../../export/zip';
import { phaseFileName, promptFolderName } from '../../export/prompt-bundle';
import type { BackendPack } from '.';

/** `travel-booking-backend` — sits next to `travel-booking-prompts`. */
export const backendFolderName = (projectName: string) =>
  promptFolderName(projectName).replace(/-prompts$/, '-backend');

/**
 * The backend ZIP: a README with the order of work, the backend phases (numbered, in order), and
 * the files at the paths the project expects (migration, tests, docs, skills). It is a separate
 * archive, so the frontend prompts ZIP never changes when a backend is added.
 */
export function backendBundle(
  pack: BackendPack,
  projectName: string,
  toolName: string,
): ZipEntry[] {
  const phases = pack.phases.map((p, i) => ({
    path: `backend-phases/${phaseFileName(i + 1, pack.phases.length, p.title)}`,
    content: `${p.markdown}\n`,
  }));
  const readme = [
    `# ${projectName} — backend`,
    '',
    `Made by Go Ship for ${toolName}. Build the frontend phases first; this adds the real backend.`,
    '',
    `## Your backend: ${pack.stack.label}`,
    ...pack.stack.reasons.map((r) => `- ${r}`),
    '',
    'The phases include the security rules (OWASP ASVS / API Top 10) for this stack, and `.claude/skills/` holds the backend skills for your coding agent.',
    '',
    '## Before backend phase 1',
    'Copy these into your project, keeping the folders:',
    ...pack.files.map((f) => `- \`${f.path}\``),
    '',
    '## Then',
    ...phases.map(
      (p, i) =>
        `${i + 1}. Paste \`${p.path}\` into ${toolName}, in the same chat. Finish its "Done when" checks before the next one.`,
    ),
    '',
    `After every phase run \`${pack.stack.testCommand}\` and paste the result into Go Ship’s Build Check. A check only counts when it ran.`,
    '',
  ].join('\n');
  return [{ path: 'README.md', content: readme }, ...phases, ...pack.files];
}
