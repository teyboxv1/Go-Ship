'use client';
import type { ProjectInput, ProjectStatus } from '@go-ship/schemas';
import { useEffect, useState } from 'react';
import { projectsApi } from '@/lib/api-client/projects';

export function useProject(id: string) {
  const [data, setData] = useState<{
    status: ProjectStatus;
    ideaText: string;
    input: ProjectInput;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    projectsApi.getRawInput(id).then(setData, (e: Error) => setError(e.message));
  }, [id]);
  return { data, error };
}
