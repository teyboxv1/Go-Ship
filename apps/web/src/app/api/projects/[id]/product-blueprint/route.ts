import { getProductBlueprint } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** Module 02 output (structured Product Blueprint for Module 03). */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => getProductBlueprint(await userContext(), { projectId: id }));
};
