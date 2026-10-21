import { analyzeProject } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';
export const maxDuration = 120;

export const POST = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => analyzeProject(await userContext(), { projectId: id }));
};
