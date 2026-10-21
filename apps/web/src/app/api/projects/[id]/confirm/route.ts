import { confirmBlueprint } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { services } from '@/server/services';

export const runtime = 'nodejs';

export const POST = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const body = await jsonBody(req);
  return handle(() => confirmBlueprint(services(), { ...body, projectId: id }));
};
