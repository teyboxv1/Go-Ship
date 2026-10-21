import { grillNextQuestion } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { services } from '@/server/services';

export const runtime = 'nodejs';

export const GET = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const deeper = new URL(req.url).searchParams.get('deeper') === '1';
  return handle(() => grillNextQuestion(services(), { projectId: id, deeper }));
};
