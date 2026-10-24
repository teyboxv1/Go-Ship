import {
  techAccept,
  techAnswer,
  techContinue,
  techCustomize,
  techReopen,
  techSetDetail,
  type ServiceContext,
} from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';
export const maxDuration = 120;

const ACTIONS: Record<string, (ctx: ServiceContext, raw: unknown) => Promise<unknown>> = {
  answer: techAnswer,
  continue: techContinue,
  reopen: techReopen,
  detail: techSetDetail,
  customize: techCustomize,
  accept: techAccept,
};

/** Tech Grill actions — each maps to one service. */
export const POST = async (
  req: Request,
  { params }: { params: Promise<{ id: string; action: string }> },
) => {
  const { id, action } = await params;
  const body = await jsonBody(req);
  const fn = ACTIONS[action];
  if (!fn)
    return Response.json(
      { error: { code: 'NOT_FOUND', message: `Unknown action "${action}"` } },
      { status: 404 },
    );
  return handle(async () => fn(await userContext(), { ...body, projectId: id }));
};
