'use client';
import { useRouter } from 'next/navigation';
import { ProjectInputForm } from '../components/project-input-form';
import { useProjectForm } from '../hooks/use-project-form';

export function ProjectInputContainer() {
  const router = useRouter();
  const form = useProjectForm((id) => router.push(`/projects/${id}`));
  return <ProjectInputForm {...form} onChange={form.set} onSubmit={form.submit} />;
}
