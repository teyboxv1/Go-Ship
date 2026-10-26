import { PromptScreen } from '@/features/prompt-screen';
import { requireSignedIn } from '@/server/require-user';

export default async function PromptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireSignedIn(`/projects/${id}/prompt`);
  return <PromptScreen projectId={id} />;
}
