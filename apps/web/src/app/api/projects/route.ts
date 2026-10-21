import { createProject, listProjects } from '@go-ship/services';
import { handle } from '@/server/http';
import { services } from '@/server/services';

export const runtime = 'nodejs';

export const GET = () => handle(() => listProjects(services()));

export const POST = async (req: Request) => {
  const body: unknown = await req.json().catch(() => null);
  return handle(() => createProject(services(), body), 201);
};
