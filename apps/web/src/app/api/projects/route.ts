import { listProjects, startProject } from '@go-ship/services';
import { handle } from '@/server/http';
import { jsonBody } from '@/server/route-helpers';
import { userContext } from '@/server/session';

export const runtime = 'nodejs';

export const GET = () => handle(async () => listProjects(await userContext()));

export const POST = async (req: Request) => {
  const body = await jsonBody(req);
  return handle(async () => startProject(await userContext(), body), 201);
};
