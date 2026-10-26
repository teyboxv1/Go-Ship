import { projectProgress } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** Status of every step (Idea → Build) and where to go next. */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => projectProgress(await userContext(), { projectId: id }));
};
