import { GrillWorkspaceContainer } from '@/features/grill-up';

export default async function GrillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GrillWorkspaceContainer projectId={id} />;
}
