import { getConversation, setLanguage, setProjectType } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody, type IdParams } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

export const GET = async (_req: Request, { params }: IdParams) => {
  const { id } = await params;
  return handle(async () => getConversation(await userContext(), { projectId: id }));
};

/** Change project type and/or language. */
export const PATCH = async (req: Request, { params }: IdParams) => {
  const { id } = await params;
  const body = await jsonBody(req);
  return handle(async () => {
    const ctx = await userContext();
    if (body.projectType !== undefined)
      setProjectType(ctx, { projectId: id, projectType: body.projectType });
    if (body.language !== undefined) setLanguage(ctx, { projectId: id, language: body.language });
    return getConversation(ctx, { projectId: id });
  });
};
