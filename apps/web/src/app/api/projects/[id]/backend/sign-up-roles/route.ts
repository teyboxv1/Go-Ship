import { setSignUpRoles } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** The signed-in owner's registration decision: the roles every new account gets. */
export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () =>
    setSignUpRoles(await userContext(), { ...(await jsonBody(req)), projectId: id }),
  );
};
