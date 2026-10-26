import { generatePrompt, latestPrompt } from '@go-ship/services';
import { handle } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** Generate the frontend prompt from the Product + confirmed Technical Blueprint. */
export const POST = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => generatePrompt(await userContext(), { projectId: id }));
};

/** The last generated prompt (no AI call), or null when the plan changed since. */
export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => latestPrompt(await userContext(), { projectId: id }));
};
