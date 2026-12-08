import { backendDecisions, confirmBackendDecisions } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** C2-E: the permission decisions of the current backend revision (owner only, no AI). */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => backendDecisions(await userContext(), { projectId: id }));
};

/** C2-E: the signed-in owner's decisions; validated against the stored revision by the service. */
export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () =>
    confirmBackendDecisions(await userContext(), { ...(await jsonBody(req)), projectId: id }),
  );
};
