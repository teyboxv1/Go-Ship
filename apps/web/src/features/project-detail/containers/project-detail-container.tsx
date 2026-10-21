'use client';
import { useRouter } from 'next/navigation';
import { ErrorState, Loading } from '@/components/ui/state';
import { BlueprintReviewContainer } from '@/features/blueprint-review';
import { NextStep } from '../components/next-step';
import { ProjectSummary } from '../components/project-summary';
import { useProject } from '../hooks/use-project';

export function ProjectDetailContainer({ id }: { id: string }) {
  const router = useRouter();
  const { data, error } = useProject(id);
  if (error) return <ErrorState message={error} />;
  if (!data) return <Loading />;
  const reviewing = data.status === 'input' || data.status === 'extracted';
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">{data.input.name}</h1>
      <ProjectSummary input={data.input} ideaText={data.ideaText} />
      {reviewing ? (
        <BlueprintReviewContainer
          projectId={id}
          hasBlueprint={data.status === 'extracted'}
          onFinalized={() => router.push(`/projects/${id}/grill`)}
        />
      ) : (
        <NextStep projectId={id} status={data.status} />
      )}
    </div>
  );
}
