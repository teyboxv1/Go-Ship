import { grillEditAnswer } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody } from '@/server/route-helpers';
import { services } from '@/server/services';

export const runtime = 'nodejs';

export const PATCH = async (
  req: Request,
  { params }: { params: Promise<{ id: string; answerId: string }> },
) => {
  const { id, answerId } = await params;
  const body = await jsonBody(req);
  return handle(() => grillEditAnswer(services(), { ...body, projectId: id, answerId }));
};
