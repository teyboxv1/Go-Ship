import type { SqlGate, SqlGateResult } from '@go-ship/services';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/*
 * The MCP server's SQL gate (C0 task 7, decision §10.1a): each run forks `worker.ts` with a heap
 * cap and a timeout, one run at a time, and caches the answer by contract revision + basis. A
 * crash, a limit or a missing runtime is `not_validated` — never `failed`, never a server crash.
 */

const WORKER = fileURLToPath(new URL('./worker.ts', import.meta.url));

export interface GateOptions {
  timeoutMs?: number;
  /** Node heap cap for the child, in MB (PGlite's WASM memory comes on top). */
  maxHeapMb?: number;
  worker?: string;
}

const notValidated = (reason: string): SqlGateResult => ({
  status: 'not_validated',
  reason,
  failures: [],
});

function runOnce(
  job: { setup: string; migration: string; tests: string },
  o: Required<GateOptions>,
) {
  return new Promise<SqlGateResult>((resolve) => {
    let done = false;
    const finish = (r: SqlGateResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (child.connected) child.disconnect();
      if (child.exitCode === null) child.kill();
      resolve(r);
    };
    const child = fork(o.worker, [], {
      execArgv: ['--import', 'tsx', `--max-old-space-size=${o.maxHeapMb}`],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const timer = setTimeout(
      () => finish(notValidated(`The SQL gate took longer than ${o.timeoutMs / 1000} s.`)),
      o.timeoutMs,
    );
    child.once('message', (m) => finish(m as SqlGateResult));
    child.once('error', (e) => finish(notValidated(`The SQL gate could not start: ${e.message}`)));
    child.once('exit', (code) =>
      finish(notValidated(`The SQL gate stopped early (exit ${code}).`)),
    );
    child.send(job);
  });
}

export function createSqlGate(opts: GateOptions = {}): SqlGate {
  const o: Required<GateOptions> = { timeoutMs: 20_000, maxHeapMb: 1024, worker: WORKER, ...opts };
  const cache = new Map<string, SqlGateResult>();
  let queue: Promise<unknown> = Promise.resolve();
  return (sql) => {
    const hit = cache.get(sql.key);
    if (hit) return Promise.resolve(hit);
    const next = queue.then(() => runOnce(sql, o));
    queue = next.catch(() => undefined);
    return next.then((r) => {
      // Only real answers are cached: a timeout may pass on the next try.
      if (r.status !== 'not_validated') cache.set(sql.key, r);
      return r;
    });
  };
}
