'use client';
import type { Project } from '@go-ship/schemas';
import { useEffect, useState } from 'react';
import { projectsApi } from '@/lib/api-client/projects';

export function useProjects() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    projectsApi.list().then(
      (r) => setProjects(r.projects),
      (e: Error) => setError(e.message),
    );
  }, []);
  return { projects, error };
}
