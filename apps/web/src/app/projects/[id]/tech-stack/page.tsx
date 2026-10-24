import { TechStackContainer } from '@/features/tech-stack';
import { requireSignedIn } from '@/server/require-user';

export default async function TechStackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSignedIn(`/projects/${id}/tech-stack`);
  return <TechStackContainer projectId={id} />;
}
