import { getRawInput } from '@go-ship/services';
import { handle } from '@/server/http';
import { services } from '@/server/services';

export const runtime = 'nodejs';

export const GET = async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return handle(() => getRawInput(services(), { projectId: id }));
};
