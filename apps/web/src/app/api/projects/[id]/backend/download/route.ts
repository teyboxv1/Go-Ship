import { downloadBackend } from '@go-ship/services';
import { handleFile } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** The backend pack as one ZIP: README, backend phases in order, migration, tests, docs, skills. */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handleFile(async () => downloadBackend(await userContext(), { projectId: id }));
};
