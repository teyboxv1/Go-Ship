import { DesignScreen } from '@/features/design-direction';
import { requireSignedIn } from '@/server/require-user';

export default async function DesignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSignedIn(`/projects/${id}/design`);
  return <DesignScreen projectId={id} />;
}
