import { downloadPrompts } from '@go-ship/services';
import { handleFile } from '@/server/http';
import type { IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

/** All prompts of the project as one ZIP, or `?phase=2` for that phase as a .md file. */
export const GET = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const phase = new URL(req.url).searchParams.get('phase') ?? undefined;
  return handleFile(async () => downloadPrompts(await userContext(), { projectId: id, phase }));
};
