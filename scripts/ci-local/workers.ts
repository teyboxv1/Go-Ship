// How many vitest workers a local run may use. Vitest's default is one per CPU thread minus one:
// 3 on GitHub's 4-vCPU runner, but 19 on a 20-thread laptop. Each worker can load PGlite (an
// in-process Postgres), so on a machine with 16 GB that default exhausts memory, swaps, and turns
// into test timeouts that have nothing to do with the code (docs/local-testing.md).
// The cap only lowers parallelism: every test, assertion and timeout stays exactly as written.
import { availableParallelism, totalmem } from 'node:os';

/** RAM budgeted per vitest worker (a PGlite worker plus its share of the run). */
export const BYTES_PER_WORKER = 2 * 1024 ** 3;
/** Override for the cap; a positive integer. */
export const OVERRIDE_VAR = 'GO_SHIP_LOCAL_VITEST_WORKERS';

export interface WorkerChoice {
  workers: number;
  why: string;
}

export interface Machine {
  cpus: number;
  totalBytes: number;
  env: NodeJS.ProcessEnv;
}

const positiveInt = (raw: string | undefined): number | null => {
  if (raw === undefined || !/^\s*\d+\s*$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return n > 0 ? n : null;
};

/** The worker count for a machine: an explicit setting wins, else one worker per 2 GiB. */
export function chooseWorkers({ cpus, totalBytes, env }: Machine): WorkerChoice {
  const explicit = positiveInt(env.VITEST_MAX_WORKERS);
  if (explicit) return { workers: explicit, why: 'VITEST_MAX_WORKERS is set' };
  const raw = env[OVERRIDE_VAR];
  const override = positiveInt(raw);
  if (raw !== undefined && !override) throw new Error(`${OVERRIDE_VAR} must be a positive integer`);
  if (override) return { workers: override, why: `${OVERRIDE_VAR} is set` };
  const byCpu = Math.max(cpus - 1, 1); // vitest's own default
  const byMemory = Math.max(Math.floor(totalBytes / BYTES_PER_WORKER), 1);
  const workers = Math.min(byCpu, byMemory);
  const gib = Math.round(totalBytes / 1024 ** 3);
  return {
    workers,
    why:
      workers < byCpu
        ? `${gib} GB of RAM at 2 GB per worker (vitest's default here would be ${byCpu})`
        : `vitest's default for ${cpus} CPU threads`,
  };
}

/** The choice for this machine, decided once per run. */
export const localWorkers = (): WorkerChoice =>
  chooseWorkers({ cpus: availableParallelism(), totalBytes: totalmem(), env: process.env });

/** Adds the worker cap to a step's environment, keeping the environment's own type. */
export const withWorkers = <T extends Record<string, string | undefined>>(
  env: T,
  choice: WorkerChoice,
): T & { VITEST_MAX_WORKERS: string } => ({ ...env, VITEST_MAX_WORKERS: String(choice.workers) });
