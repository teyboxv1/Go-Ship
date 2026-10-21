'use client';
import { ErrorState, Loading } from '@/components/ui/state';
import { ProjectSummary } from '../components/project-summary';
import { useProject } from '../hooks/use-project';

export function ProjectDetailContainer({ id }: { id: string }) {
  const { data, error } = useProject(id);
  if (error) return <ErrorState message={error} />;
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{data.input.name}</h1>
      <ProjectSummary input={data.input} ideaText={data.ideaText} />
    </div>
  );
}
