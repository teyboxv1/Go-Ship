import { TechGrillContainer } from '@/features/tech-grill';
import { requireSignedIn } from '@/server/require-user';

export default async function TechStackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSignedIn(`/projects/${id}/tech-stack`);
  return <TechGrillContainer projectId={id} />;
}
