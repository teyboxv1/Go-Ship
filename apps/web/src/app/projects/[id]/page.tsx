import { WorkspaceContainer } from '@/features/workspace';
import { requireSignedIn } from '@/server/require-user';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSignedIn(`/projects/${id}`);
  return <WorkspaceContainer projectId={id} />;
}
