import { createFollowUp, listFollowUps } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';
export const maxDuration = 120;

export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => listFollowUps(await userContext(), { projectId: id }));
};

/** Iteration loop: the user's feedback → a targeted follow-up prompt. */
export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const body = await jsonBody(req);
  return handle(async () => createFollowUp(await userContext(), { ...body, projectId: id }), 201);
};
