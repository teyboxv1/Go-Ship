import { chooseBackendStack } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** A technical user's "change stack": recorded as a Technical Blueprint user decision. */
export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () =>
    chooseBackendStack(await userContext(), { ...(await jsonBody(req)), projectId: id }),
  );
};
