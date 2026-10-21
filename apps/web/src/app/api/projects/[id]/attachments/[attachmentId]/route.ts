import { removeAttachment } from '@go-ship/services';
import { handle } from '@/server/http';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

export const DELETE = async (
  _req: Request,
  { params }: { params: Promise<{ id: string; attachmentId: string }> },
) => {
  const { id, attachmentId } = await params;
  return handle(async () => removeAttachment(await userContext(), { projectId: id, attachmentId }));
};
