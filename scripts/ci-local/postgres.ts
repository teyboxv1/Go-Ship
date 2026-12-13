// A disposable PostgreSQL server for the local CI run, in this order of preference:
//   1. GO_SHIP_LOCAL_PG_URL: a server you started (must be on this machine; databases are created
//      and dropped in it, so never point it at data you care about);
//   2. Docker (docker/test-postgres): postgres:16 + pgTAP, data in tmpfs, removed afterwards;
//   3. local PostgreSQL binaries (PG_BIN, or C:\Program Files\PostgreSQL\<n>\bin): a throwaway
//      cluster in the temp folder on a free port, stopped and deleted afterwards.
// It never touches an existing cluster's data directory and never connects to a remote host.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface Pg {
  kind: string;
  major: number | null;
  host: string;
  port: number;
  user: string;
  password: string;
  binDir?: string;
  stop(): void;
}

const EXE = process.platform === 'win32' ? '.exe' : '';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const freePort = () =>
  new Promise<number>((ok, fail) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
    s.on('error', fail);
  });

const has = (cmd: string, args = ['--version']) =>
  spawnSync(cmd, args, { stdio: 'ignore' }).status === 0;

/** Candidate bin folders: PG_BIN first, then installed versions (newest first). */
function binDirs(): string[] {
  const out = process.env.PG_BIN ? [process.env.PG_BIN] : [];
  const base = 'C:\\Program Files\\PostgreSQL';
  if (process.platform === 'win32' && existsSync(base))
    for (const v of readdirSync(base).sort((a, b) => Number(b) - Number(a)))
      out.push(join(base, v, 'bin'));
  return out.filter((d) => existsSync(join(d, `initdb${EXE}`)));
}

const majorOf = (bin: string) =>
  Number(
    /(\d+)/.exec(execFileSync(join(bin, `pg_ctl${EXE}`), ['--version'], { encoding: 'utf8' }))?.[1],
  );

async function fromBinaries(want: number, anyMajor: boolean): Promise<Pg | null> {
  const dirs = binDirs().map((d) => ({ d, major: majorOf(d) }));
  const pick = dirs.find((x) => x.major === want) ?? (anyMajor ? dirs[0] : undefined);
  if (!pick) return null;
  const data = mkdtempSync(join(tmpdir(), 'goship-ci-pg-'));
  const port = await freePort();
  // stdio 'ignore': the server pg_ctl starts inherits any pipe and would hold it open forever.
  const run = (exe: string, args: string[]) =>
    execFileSync(join(pick.d, exe + EXE), args, { stdio: 'ignore' });
  run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync']);
  run('pg_ctl', [
    '-D',
    data,
    '-o',
    `-p ${port} -c listen_addresses=127.0.0.1`,
    '-l',
    join(data, 'log.txt'),
    '-w',
    'start',
  ]);
  return {
    kind: `local binaries (PostgreSQL ${pick.major}, ${pick.d})`,
    major: pick.major,
    host: '127.0.0.1',
    port,
    user: 'postgres',
    password: '',
    binDir: pick.d,
    stop() {
      spawnSync(join(pick.d, `pg_ctl${EXE}`), ['-D', data, '-m', 'fast', '-w', 'stop'], {
        stdio: 'ignore',
      });
      rmSync(data, { recursive: true, force: true });
    },
  };
}

function fromDocker(root: string): Pg | null {
  if (!has('docker', ['info'])) return null;
  const file = join(root, 'docker/test-postgres/compose.yml');
  const project = `goship-ci-${process.pid}`;
  const dc = (...a: string[]) =>
    execFileSync('docker', ['compose', '-p', project, '-f', file, ...a], { stdio: 'inherit' });
  dc('up', '-d', '--build', '--wait');
  return {
    kind: 'Docker (postgres:16 + pgTAP, tmpfs)',
    major: 16,
    host: '127.0.0.1',
    port: Number(process.env.GO_SHIP_LOCAL_PG_PORT ?? 54316),
    user: 'postgres',
    password: 'postgres',
    stop: () => dc('down', '-v', '--remove-orphans'),
  };
}

function fromUrl(raw: string): Pg {
  const u = new URL(raw);
  if (!LOCAL_HOSTS.has(u.hostname))
    throw new Error(`GO_SHIP_LOCAL_PG_URL must point at this machine (got host "${u.hostname}")`);
  return {
    kind: `GO_SHIP_LOCAL_PG_URL (${u.hostname}:${u.port || 5432})`,
    major: null,
    host: u.hostname,
    port: Number(u.port || 5432),
    user: decodeURIComponent(u.username || 'postgres'),
    password: decodeURIComponent(u.password),
    stop() {},
  };
}

/** Start (or attach to) a disposable server. Returns null when none can be provided. */
export async function startPostgres(
  root: string,
  { want = 16, anyMajor = false } = {},
): Promise<Pg | null> {
  const pg = process.env.GO_SHIP_LOCAL_PG_URL
    ? fromUrl(process.env.GO_SHIP_LOCAL_PG_URL)
    : (fromDocker(root) ?? (await fromBinaries(want, anyMajor)));
  // psql (the client) of any local install works against the server; put it on PATH.
  if (pg && !pg.binDir) pg.binDir = binDirs()[0];
  return pg;
}

/** Connection URL for one database of the server. */
export const urlFor = (pg: Pg, db: string) =>
  `postgres://${encodeURIComponent(pg.user)}${pg.password ? ':' + encodeURIComponent(pg.password) : ''}@${pg.host}:${pg.port}/${db}`;

/** PG* variables (psql, Laravel) for one database. */
export const pgEnv = (pg: Pg, db: string) => ({
  PGHOST: pg.host,
  PGPORT: String(pg.port),
  PGUSER: pg.user,
  PGPASSWORD: pg.password,
  PGDATABASE: db,
});
