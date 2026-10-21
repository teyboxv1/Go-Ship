import { grillCurrentRound } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';
export const maxDuration = 120;

export const GET = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const deeper = new URL(req.url).searchParams.get('deeper') === '1';
  return handle(async () => grillCurrentRound(await userContext(), { projectId: id, deeper }));
};
