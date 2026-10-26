import { ProjectHome } from '@/features/project-steps';
import { requireSignedIn } from '@/server/require-user';

export default async function ProjectHomePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSignedIn(`/projects/${id}/home`);
  return <ProjectHome projectId={id} />;
}
