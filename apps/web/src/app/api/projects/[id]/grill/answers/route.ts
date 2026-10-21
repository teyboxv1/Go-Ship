import { grillAnswerRound } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';
export const maxDuration = 120;

export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const body = await jsonBody(req);
  return handle(async () => grillAnswerRound(await userContext(), { ...body, projectId: id }));
};
