import 'server-only';
import { createServiceContext, type ServiceContext } from '@go-ship/services';
import { resolve } from 'node:path';

let ctx: ServiceContext | undefined;

/** One shared context per server process. DB defaults to the repo root so MCP and web share data. */
export function services(): ServiceContext {
  ctx ??= createServiceContext({
    dbPath: process.env.GO_SHIP_DB_PATH ?? resolve(process.cwd(), '../../go-ship.db'),
  });
  return ctx;
}
