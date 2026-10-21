import { getBlueprint } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { services } from '@/server/services';

export const runtime = 'nodejs';

export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(() => getBlueprint(services(), { projectId: id }));
};
