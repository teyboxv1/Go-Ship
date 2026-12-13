// Process helpers for the local CI runner: run a ci.yml script under bash with its output both
// shown and kept in a log, find the tools a job needs, and read test counts back from the logs.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';

/** Git Bash on Windows (never the WSL `bash.exe` stub), plain bash elsewhere. */
export function findBash(): string | null {
  if (process.env.GO_SHIP_BASH) return process.env.GO_SHIP_BASH;
  if (process.platform !== 'win32') return 'bash';
  for (const p of [
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
  ])
    if (existsSync(p)) return p;
  return null;
}

export const onPath = (cmd: string, args = ['--version'], env: NodeJS.ProcessEnv = process.env) =>
  (process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/d', '/c', cmd, ...args], { stdio: 'ignore', env }) // finds .bat/.cmd too
    : spawnSync(cmd, args, { stdio: 'ignore', env })
  ).status === 0;

export interface RunOpts {
  cwd: string;
  env: NodeJS.ProcessEnv;
  log: string;
}

/** Run `script` with bash; resolves to the exit code. Output goes to the console and `log`. */
export function runScript(bash: string, script: string, opts: RunOpts): Promise<number> {
  appendFileSync(opts.log, `\n$ ${script.split('\n').join('\n  ')}\n`);
  return runProcess(bash, ['-eo', 'pipefail', '-c', script], opts);
}

/** Run a program; resolves to the exit code. Output goes to the console and `log`. */
export function runProcess(
  file: string,
  args: string[],
  { cwd, env, log }: RunOpts,
): Promise<number> {
  return new Promise((done) => {
    const p = spawn(file, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const tee = (out: NodeJS.WriteStream) => (chunk: Buffer) => {
      out.write(chunk);
      appendFileSync(log, chunk);
    };
    p.stdout.on('data', tee(process.stdout));
    p.stderr.on('data', tee(process.stderr));
    p.on('close', (code) => done(code ?? 1));
    p.on('error', (e) => {
      appendFileSync(log, `\n${e.message}\n`);
      done(1);
    });
  });
}

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const strip = (s: string) => s.replace(ANSI, '');

/** Counts read from a job log: vitest summaries, pgTAP sample results, known gaps, mutations. */
export function countsFrom(text: string) {
  const t = strip(text);
  const sum = (re: RegExp) => [...t.matchAll(re)].reduce((n, m) => n + Number(m[1]), 0);
  return {
    vitestFiles: sum(/^\s*Test Files\s+.*?(\d+) passed/gm),
    vitestFailedFiles: sum(/^\s*Test Files\s+(\d+) failed/gm),
    vitestTests: sum(/^\s*Tests\s+(?:\d+ failed \| )?(\d+) passed/gm),
    vitestFailed: sum(/^\s*Tests\s+(\d+) failed/gm),
    vitestSkipped: sum(/^\s*Tests\s+.*?(\d+) skipped/gm),
    vitestTodo: sum(/^\s*Tests\s+.*?(\d+) todo/gm),
    pestPassed: sum(/^\s*Tests:\s+.*?(\d+) passed/gm),
    pestFailed: sum(/^\s*Tests:\s+(\d+) failed/gm),
    pestTodo: sum(/^\s*Tests:\s+.*?(\d+) todo/gm),
    pgtapPass: (t.match(/^PASS \S+ \(/gm) ?? []).length,
    pgtapFail: (t.match(/^FAIL \S+ \(/gm) ?? []).length,
    knownGaps: (t.match(/^KNOWN GAP (?!NO LONGER)/gm) ?? []).length,
    gapNoLongerFails: (t.match(/KNOWN GAP NO LONGER FAILS/g) ?? []).length,
  };
}
