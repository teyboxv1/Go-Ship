// The local runner must cover every GitHub CI job and step: this fails when ci.yml gains a job,
// a step the runner would not run, or a database variable it would not point at the local server.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GITHUB_ONLY, JOBS, localEnv, skipReason } from './jobs';
import { jobEnv, jobSteps } from './workflow';

const root = resolve(__dirname, '../..');
const ciJobs = [
  ...readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')
    .split(/\r?\n/)
    .slice(1)
    .join('\n')
    .split(/^jobs:$/m)[1]!
    .matchAll(/^ {2}([\w-]+):$/gm),
].map((m) => m[1]);
const db = {
  url: 'postgres://u:p@127.0.0.1:1/d',
  host: '127.0.0.1',
  port: 1,
  user: 'u',
  password: 'p',
  name: 'd',
};

describe('pnpm ci:local covers .github/workflows/ci.yml', () => {
  it('knows every job, in the same order', () => {
    expect(JOBS.map((j) => j.job)).toEqual(ciJobs);
  });

  it.each(ciJobs)('%s: every script step runs locally or has a stated replacement', (job) => {
    const steps = jobSteps(root, job).filter((s) => s.run);
    expect(steps.length).toBeGreaterThan(0);
    for (const s of steps) {
      if (skipReason(s)) continue;
      expect(s.run, `${job}: "${s.name}"`).not.toContain('${{');
    }
  });

  it('replaces only steps that exist (no stale entries)', () => {
    const all = ciJobs.flatMap((j) => jobSteps(root, j));
    for (const g of GITHUB_ONLY)
      expect(
        all.some((s) => (g.name ? s.name === g.name : s.run === g.run)),
        JSON.stringify(g),
      ).toBe(true);
  });

  it.each(ciJobs)('%s: no database setting still points at GitHub', (job) => {
    const vars = Object.assign({}, jobEnv(root, job), ...jobSteps(root, job).map((s) => s.env));
    const env = localEnv(vars, db, 16);
    expect(Object.values(env).join(' ')).not.toMatch(/localhost|:5432/);
  });

  it('runs the mutation and security-evidence steps', () => {
    const names = ciJobs.flatMap((j) => jobSteps(root, j)).filter((s) => s.run && !skipReason(s));
    expect(names.filter((s) => s.name?.startsWith('Mutation check')).length).toBeGreaterThanOrEqual(
      6,
    );
    expect(
      names.filter((s) => s.name?.startsWith('Security evidence')).every((s) => s.always),
    ).toBe(true);
  });
});
