import { getBlueprint } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => getBlueprint(await userContext(), { projectId: id }));
};
