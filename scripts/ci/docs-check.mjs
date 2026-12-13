/* global process, console, TextDecoder */
// Light validation for documentation-only changes (CI only): each changed, allow-listed doc is
// valid UTF-8, has no merge-conflict markers, and its relative Markdown links point at files that
// exist. Deleted docs are skipped. Usage: DOCS_FILES='["docs/a.md"]' node scripts/ci/docs-check.mjs
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LINK = /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;

/** Problems in one Markdown document (`exists` checks a repo-relative path). */
export function checkDoc(path, bytes, exists) {
  const problems = [];
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return [`${path}: not valid UTF-8`];
  }
  const lines = text.split(/\r?\n/);
  let fenced = false;
  lines.forEach((line, i) => {
    if (/^(<{7}|>{7})( |$)/.test(line)) problems.push(`${path}:${i + 1}: merge-conflict marker`);
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) return;
    for (const m of line.matchAll(LINK)) {
      const target = m[1];
      if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) continue;
      const file = decodeURIComponent(target.split('#')[0].split('?')[0]);
      if (!file) continue;
      const rel = file.startsWith('/')
        ? file.slice(1)
        : join(dirname(path), file).replace(/\\/g, '/');
      if (!exists(rel)) problems.push(`${path}:${i + 1}: broken relative link ${target}`);
    }
  });
  return problems;
}

function main() {
  const files = JSON.parse(process.env.DOCS_FILES ?? '[]');
  const problems = [];
  let checked = 0;
  for (const f of files) {
    if (!existsSync(f)) {
      console.log(`deleted (skipped): ${f}`);
      continue;
    }
    checked++;
    problems.push(...checkDoc(f, readFileSync(f), (p) => existsSync(p)));
  }
  console.log(`checked ${checked} doc(s)`);
  for (const p of problems) console.log(`::error::${p}`);
  process.exit(problems.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
