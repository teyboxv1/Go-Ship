import { BackendScreen } from '@/features/backend-step';
import { requireSignedIn } from '@/server/require-user';

export default async function BackendPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSignedIn(`/projects/${id}/backend`);
  return <BackendScreen projectId={id} />;
}
