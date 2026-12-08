import { previewBackendDecisions } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** C2 remediation: what the owner's decisions would change (same checks as saving; nothing saved). */
export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () =>
    previewBackendDecisions(await userContext(), { ...(await jsonBody(req)), projectId: id }),
  );
};
