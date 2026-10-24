import { continueToTechStack } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** "Continue to Tech Stack" — only on the user's explicit choice. */
export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const body = await jsonBody(req);
  return handle(async () => continueToTechStack(await userContext(), { ...body, projectId: id }));
};
