import { listBuildChecks } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** Read-only history. Running a check reads local files, so it only happens through the MCP server. */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => listBuildChecks(await userContext(), { projectId: id }));
};
