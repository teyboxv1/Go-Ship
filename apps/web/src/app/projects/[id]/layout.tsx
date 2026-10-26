import { Suspense, type ReactNode } from 'react';
import { ProjectStepBar } from '@/features/project-steps';

/** Every project screen shows the step bar (Idea → Build) above its content. */
export default async function ProjectLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <>
      <Suspense fallback={<div className="h-12 border-b border-line" />}>
        <ProjectStepBar projectId={id} />
      </Suspense>
      {children}
    </>
  );
}
