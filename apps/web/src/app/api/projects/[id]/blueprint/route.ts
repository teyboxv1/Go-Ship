import { editBlueprint, getBlueprint } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => getBlueprint(await userContext(), { projectId: id }));
};

/** Live Blueprint edits (items + modules/journeys). */
export const PATCH = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const body = await jsonBody(req);
  return handle(async () => editBlueprint(await userContext(), { ...body, projectId: id }));
};
