/* global process, console */
// Path-aware CI classification (CI only). Fail-closed: anything not on an explicit allow-list is
// "full", and so is every event that is not a pull request, an empty or unreadable file list, and
// a path-filter step that did not succeed.
//
//   full      – every job: fast, pglite shards, postgres, typescript, laravel, marketing
//   marketing – only apps/marketing/** changed (plus, optionally, allow-listed docs)
//   docs      – only allow-listed, non-executable documentation changed
//
// Usage (in the workflow): EVENT, FILTER_OUTCOME and CHANGED_FILES (JSON array from
// dorny/paths-filter `list-files: json`) in the environment; writes GITHUB_OUTPUT.
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Root files that are documentation only. Nothing reads them in a build or a test. */
const DOC_ROOT_FILES = new Set(['README.md', 'AGENTS.md', 'CLAUDE.md']);
/** Folders whose `.md` files are documentation only (other extensions there are not). */
const DOC_DIRS = ['docs/', '.claude/skills/', '.agents/skills/'];
const MARKETING_DIR = 'apps/marketing/';
const GITHUB_PR_FILES_LIMIT = 3000;

/** A path the allow-lists can be trusted with: relative, POSIX, no traversal. */
function isPlainPath(p) {
  return (
    typeof p === 'string' &&
    p.length > 0 &&
    !p.startsWith('/') &&
    !p.includes('\\') &&
    !p.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')
  );
}

export function isDoc(p) {
  if (!isPlainPath(p)) return false;
  if (DOC_ROOT_FILES.has(p)) return true;
  return p.endsWith('.md') && DOC_DIRS.some((d) => p.startsWith(d));
}

export function isMarketing(p) {
  return isPlainPath(p) && p.startsWith(MARKETING_DIR);
}

/**
 * @param {{ event: string, filterOutcome: string, files: unknown }} input
 * @returns {{ mode: 'full'|'marketing'|'docs', classifierOk: boolean, docsFiles: string[],
 *   reasons: string[] }}
 */
export function classify({ event, filterOutcome, files }) {
  const reasons = [];
  if (event !== 'pull_request') {
    return {
      mode: 'full',
      classifierOk: true,
      docsFiles: [],
      reasons: [`event ${event}: always full`],
    };
  }
  if (filterOutcome !== 'success') {
    reasons.push(`path filter outcome "${filterOutcome}": full (fail-closed)`);
    return { mode: 'full', classifierOk: false, docsFiles: [], reasons };
  }
  if (!Array.isArray(files) || files.some((f) => typeof f !== 'string')) {
    reasons.push('changed-file list unreadable: full (fail-closed)');
    return { mode: 'full', classifierOk: false, docsFiles: [], reasons };
  }
  if (files.length === 0) {
    return { mode: 'full', classifierOk: true, docsFiles: [], reasons: ['no changed files: full'] };
  }
  // GitHub's PR files API stops at 3000 files: a longer list may hide an engine path.
  if (files.length >= GITHUB_PR_FILES_LIMIT) {
    return {
      mode: 'full',
      classifierOk: true,
      docsFiles: [],
      reasons: [`${files.length} changed files (API limit ${GITHUB_PR_FILES_LIMIT}): full`],
    };
  }
  const docsFiles = files.filter(isDoc);
  const marketing = files.filter(isMarketing);
  const engine = files.filter((f) => !isDoc(f) && !isMarketing(f));
  reasons.push(
    `${files.length} changed: ${engine.length} engine/other, ${marketing.length} marketing, ${docsFiles.length} docs`,
  );
  if (engine.length) {
    reasons.push(
      `full because of: ${engine.slice(0, 10).join(', ')}${engine.length > 10 ? ', …' : ''}`,
    );
    return { mode: 'full', classifierOk: true, docsFiles, reasons };
  }
  if (marketing.length) return { mode: 'marketing', classifierOk: true, docsFiles, reasons };
  return { mode: 'docs', classifierOk: true, docsFiles, reasons };
}

function main() {
  let files;
  try {
    files = JSON.parse(process.env.CHANGED_FILES ?? 'null');
  } catch {
    files = null;
  }
  const r = classify({
    event: process.env.EVENT ?? '',
    filterOutcome: process.env.FILTER_OUTCOME ?? '',
    files,
  });
  const out = [
    `mode=${r.mode}`,
    `classifier_ok=${r.classifierOk}`,
    `docs_changed=${r.docsFiles.length > 0}`,
    `docs_files=${JSON.stringify(r.docsFiles)}`,
  ];
  for (const line of r.reasons) console.log(line);
  console.log(out.join('\n'));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, out.join('\n') + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) {
    const summary = [`### CI classification: \`${r.mode}\``, ...r.reasons.map((x) => `- ${x}`)];
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
