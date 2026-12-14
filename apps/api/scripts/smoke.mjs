/* global process, console, fetch, setTimeout */
/*
 * Boot smoke test of the compiled artifact (api plan §10): runs `node dist/public.js` as a real
 * process with a production environment and checks it over HTTP, then checks that a bad
 * environment stops it before it listens. Usage (after the build): node scripts/smoke.mjs
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://go-ship.example';
const failures = [];
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures.push(label);
};

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

/** Only what Node needs plus the API variables: no inherited secrets reach the process. */
function environment(extra) {
  const base = { PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '' };
  return {
    ...base,
    API_PROFILE: 'public',
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'info',
    ...extra,
  };
}

function start(env) {
  const child = spawn(process.execPath, ['dist/public.js'], { cwd: apiDir, env });
  const output = { stdout: '', stderr: '' };
  child.stdout.on('data', (chunk) => (output.stdout += chunk));
  child.stderr.on('data', (chunk) => (output.stderr += chunk));
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  return { child, output, exited };
}

async function waitForHealth(base, exited) {
  let done = false;
  void exited.then(() => (done = true));
  for (let i = 0; i < 100 && !done; i++) {
    try {
      return await fetch(`${base}/health`);
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  return null;
}

async function bootChecks() {
  const port = await freePort();
  const run = start(
    environment({ PORT: String(port), CORS_ORIGINS: ORIGIN, CLIENT_IP_HEADER: 'cf-connecting-ip' }),
  );
  const base = `http://127.0.0.1:${port}`;
  const startedAt = Date.now();
  const health = await waitForHealth(base, run.exited);
  check(health?.status === 200, `GET /health → 200 (ready in ${Date.now() - startedAt} ms)`);
  if (health) {
    check(JSON.stringify(await health.json()) === '{"status":"ok"}', 'body is {"status":"ok"}');
    check(health.headers.get('cache-control') === 'no-store', 'cache-control: no-store');
    check(
      health.headers.get('x-content-type-options') === 'nosniff',
      'x-content-type-options: nosniff',
    );
    check(/^[0-9a-f-]{36}$/.test(health.headers.get('x-request-id') ?? ''), 'x-request-id is set');
    const openapi = await fetch(`${base}/openapi.json`);
    check(openapi.status === 404, 'production: /openapi.json → 404');
    const unknown = await fetch(`${base}/v1/unknown`);
    check(
      unknown.status === 404 && (await unknown.json()).error?.code === 'NOT_FOUND',
      'unknown route → 404 error body',
    );
    const cors = await fetch(`${base}/health`, { headers: { origin: 'https://evil.example' } });
    check(
      cors.headers.get('access-control-allow-origin') === null,
      'foreign origin gets no CORS header',
    );
    const allowed = await fetch(`${base}/health`, { headers: { origin: ORIGIN } });
    check(
      allowed.headers.get('access-control-allow-origin') === ORIGIN,
      'allowed origin gets its CORS header',
    );
  }
  run.child.kill();
  await run.exited;
  const logs = run.output.stdout;
  check(
    logs.includes('"msg":"Nest application successfully started"'),
    'logs are JSON lines from pino',
  );
  check(!logs.includes('remoteAddress'), 'logs carry no client address');
}

async function badEnvironmentChecks() {
  const run = start(environment({ PORT: String(await freePort()) }));
  const code = await run.exited;
  check(code === 1, `production without CORS_ORIGINS/CLIENT_IP_HEADER exits 1 (got ${code})`);
  check(
    run.output.stderr.includes('CORS_ORIGINS: is required in production'),
    'stderr names CORS_ORIGINS',
  );
  check(
    run.output.stderr.includes('CLIENT_IP_HEADER: is required in production'),
    'stderr names CLIENT_IP_HEADER',
  );
  check(!run.output.stderr.includes('    at '), 'no stack trace');
}

await bootChecks();
await badEnvironmentChecks();
console.log(
  failures.length === 0 ? 'smoke: all checks passed' : `smoke: ${failures.length} check(s) failed`,
);
process.exitCode = failures.length === 0 ? 0 : 1;
