import { exportProjectFiles } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** Project files for the AI coding tool (rules file, spec, phases). */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => exportProjectFiles(await userContext(), { projectId: id }));
};
