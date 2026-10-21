import { editMessage } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

export const PATCH = async (
  req: Request,
  { params }: { params: Promise<{ id: string; messageId: string }> },
) => {
  const { id, messageId } = await params;
  const body = await jsonBody(req);
  return handle(async () =>
    editMessage(await userContext(), { ...body, projectId: id, messageId }),
  );
};
