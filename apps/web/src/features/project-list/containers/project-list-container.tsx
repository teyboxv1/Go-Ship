'use client';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state';
import { ProjectList } from '../components/project-list';
import { useProjects } from '../hooks/use-projects';

export function ProjectListContainer() {
  const { projects, error } = useProjects();
  if (error) return <ErrorState message={error} />;
  if (!projects) return <Loading />;
  if (projects.length === 0)
    return (
      <EmptyState
        title="No projects yet. Describe your first idea to get started."
        action={
          <Link href="/projects/new">
            <Button>New project</Button>
          </Link>
        }
      />
    );
  return <ProjectList projects={projects} />;
}
