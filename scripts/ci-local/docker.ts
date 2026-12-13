// Docker for the local CI run: find the CLI (Docker Desktop's per-user install is often not on
// PATH yet), and run a whole GitHub job inside a Linux container (docker/ci-job) when this
// machine lacks the job's tools. The container gets the snapshot's files (git archive, never
// the Windows node_modules), installs the workspace itself, joins the test database's network,
// and each ci.yml step runs in it with `docker exec`. It is removed afterwards.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { runProcess, type RunOpts } from './exec';

const CANDIDATES = [
  join(process.env.LOCALAPPDATA ?? '', 'Programs/DockerDesktop/resources/bin/docker.exe'),
  'C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe',
];

/** The docker CLI when its engine answers, else null. */
export function findDocker(): string | null {
  for (const bin of ['docker', ...CANDIDATES.filter((p) => existsSync(p))])
    if (spawnSync(bin, ['info'], { stdio: 'ignore', timeout: 30_000 }).status === 0) return bin;
  return null;
}

export const IMAGE = 'goship-ci-job:local';
export const CACHE_VOLUME = 'goship-ci-cache';

export interface JobContainer {
  id: string;
  exec(script: string, cwd: string, env: Record<string, string>, opts: RunOpts): Promise<number>;
  copyOut(path: string, dest: string): boolean;
  remove(): void;
}

/** Builds the job image, starts a container with the snapshot's files and its workspace installed. */
export async function startJobContainer(
  docker: string,
  root: string,
  commit: string,
  network: string,
  opts: RunOpts,
): Promise<JobContainer | null> {
  const run = (args: string[]) => runProcess(docker, args, opts);
  if (await run(['build', '-q', '-t', IMAGE, join(root, 'docker/ci-job')])) return null;
  const name = `goship-ci-job-${process.pid}`;
  const id = execFileSync(
    docker,
    [
      'run',
      '-d',
      '--rm',
      '--name',
      name,
      '--network',
      network,
      '-v',
      `${CACHE_VOLUME}:/cache`,
      IMAGE,
      'sleep',
      'infinity',
    ],
    { encoding: 'utf8' },
  ).trim();
  const c: JobContainer = {
    id,
    exec(script, cwd, env, o) {
      const vars = Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
      return runProcess(
        docker,
        ['exec', '-w', `/ci/${cwd}`, ...vars, id, 'bash', '-eo', 'pipefail', '-c', script],
        o,
      );
    },
    copyOut(path, dest) {
      mkdirSync(join(dest, '..'), { recursive: true });
      return spawnSync(docker, ['cp', `${id}:/ci/${path}`, dest], { stdio: 'ignore' }).status === 0;
    },
    remove: () => void spawnSync(docker, ['rm', '-f', id], { stdio: 'ignore' }),
  };
  // The snapshot commit (HEAD + uncommitted changes) as files, then the workspace for Linux.
  const tar = execFileSync(
    'git',
    // LF, as checked out on GitHub (archive applies core.autocrlf like a checkout would).
    ['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', commit],
    {
      cwd: root,
      maxBuffer: 1 << 30,
    },
  );
  const put = spawnSync(docker, ['exec', '-i', id, 'tar', '-x', '-C', '/ci'], { input: tar });
  if (put.status !== 0) {
    c.remove();
    return null;
  }
  if (await c.exec('pnpm install --frozen-lockfile', '.', {}, opts)) {
    c.remove();
    return null;
  }
  return c;
}
