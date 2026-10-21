import { ProjectDetailContainer } from '@/features/project-detail';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetailContainer id={id} />;
}
