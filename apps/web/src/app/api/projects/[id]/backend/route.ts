import { generateBackendPack, latestBackendPack, planBackend } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** Plan the backend (one AI call when the product changed) and build its pack. */
export const POST = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => {
    const ctx = await userContext();
    const { contract } = await planBackend(ctx, { projectId: id });
    const pack = await generateBackendPack(ctx, { projectId: id });
    return { contract, pack };
  });
};

/** The last planned backend and its pack (no AI call), or nulls when not planned yet. */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => latestBackendPack(await userContext(), { projectId: id }));
};
