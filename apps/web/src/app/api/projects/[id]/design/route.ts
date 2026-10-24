import { chooseDesign, designOptions } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** Design Direction: three options plus the current design. */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => designOptions(await userContext(), { projectId: id }));
};

/** Saves the user's design pick and tweaks. */
export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const body = await jsonBody(req);
  return handle(async () => chooseDesign(await userContext(), { ...body, projectId: id }));
};
