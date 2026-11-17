import { listBackendChecks } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** Backend Build Check history (read-only; checks run from the local MCP server). */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => listBackendChecks(await userContext(), { projectId: id }));
};
