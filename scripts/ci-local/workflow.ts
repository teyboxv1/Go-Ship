// Reads the script steps of .github/workflows/ci.yml, so the local runner executes exactly what
// GitHub runs (the inline mutation checks especially) without a copy that could drift.
// Deliberately strict: a missing job or an unreadable step is an error, never a skip.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Step {
  name: string | null;
  uses: string | null;
  run: string | null;
  cwd: string | null;
  env: Record<string, string>;
  /** `if: always()`: runs after an earlier step failed (the only `if` ci.yml uses). */
  always: boolean;
}

const indentOf = (line: string) => line.length - line.trimStart().length;
const unquote = (s: string) =>
  s
    .trim()
    .replace(/^'(.*)'$/, '$1')
    .replace(/^"(.*)"$/, '$1');

/** The lines of one job (`  <job>:` under `jobs:`), without the header. */
function jobLines(root: string, job: string): string[] {
  const lines = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((l) => l === `  ${job}:`);
  if (start < 0) throw new Error(`ci.yml: job "${job}" not found (did the workflow change?)`);
  const end = lines.findIndex((l, i) => i > start && /^ {2}\S/.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end);
}

/** A `key: value` map or `key: |` block starting at line i (returns the value and next line). */
function readBlock(lines: string[], i: number, own: number) {
  const m = /^\s*[\w-]+:\s*(.*)$/.exec(lines[i]!)!;
  if (m[1] && m[1] !== '|' && m[1] !== '>-') return { value: unquote(m[1]), next: i + 1 };
  const out: string[] = [];
  let j = i + 1;
  for (; j < lines.length; j++) {
    if (lines[j]!.trim() && indentOf(lines[j]!) <= own) break;
    out.push(lines[j]!);
  }
  const pad = Math.min(...out.filter((s) => s.trim()).map(indentOf));
  return {
    value: out
      .map((s) => s.slice(pad))
      .join('\n')
      .trim(),
    next: j,
  };
}

/** `KEY: value` pairs of an env block. */
const envOf = (text: string): Record<string, string> =>
  Object.fromEntries(
    text
      .split('\n')
      .map((l) => /^([A-Z_][A-Z0-9_]*):\s*(.*)$/.exec(l.trim()))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => [m[1]!, unquote(m[2]!)]),
  );

/** The job-level `env:` of a job. */
export function jobEnv(root: string, job: string): Record<string, string> {
  const body = jobLines(root, job);
  const at = body.findIndex((l) => l === '    env:');
  return at < 0 ? {} : envOf(readBlock(body, at, 4).value);
}

/** Every step of a job: { name, uses, run, cwd, env }, in order. */
export function jobSteps(root: string, job: string): Step[] {
  const body = jobLines(root, job);
  const steps: Step[] = [];
  for (let i = 0; i < body.length; i++) {
    const m = /^(\s*)- (\w[\w-]*):\s*(.*)$/.exec(body[i]!);
    if (!m) continue;
    const own = m[1]!.length;
    const step: Step = {
      name: null,
      uses: null,
      run: null,
      cwd: null,
      env: {},
      always: false,
    };
    let j = i;
    body[j] = body[j]!.replace('- ', '  '); // read the first key like the others
    while (j < body.length && (j === i || !body[j]!.trim() || indentOf(body[j]!) > own)) {
      const k = /^\s*([\w-]+):/.exec(body[j]!);
      if (!k || indentOf(body[j]!) !== own + 2) {
        j++;
        continue;
      }
      const { value, next } = readBlock(body, j, own + 2);
      if (k[1] === 'name') step.name = value;
      if (k[1] === 'uses') step.uses = value;
      if (k[1] === 'run') step.run = value;
      if (k[1] === 'working-directory') step.cwd = value;
      if (k[1] === 'env') step.env = envOf(value);
      if (k[1] === 'if') {
        if (value !== 'always()') throw new Error(`ci.yml: unsupported "if: ${value}"`);
        step.always = true;
      }
      j = next;
    }
    steps.push(step);
    i = j - 1;
  }
  if (!steps.length) throw new Error(`ci.yml: job "${job}" has no steps`);
  return steps;
}
