import type { Project, ProjectInput, ProjectInputDraft, ProjectStatus } from '@go-ship/schemas';
import { request } from './http';

export const projectsApi = {
  list: () => request<{ projects: Project[] }>('/api/projects'),
  create: (input: ProjectInputDraft) =>
    request<{ project: Project }>('/api/projects', { method: 'POST', body: JSON.stringify(input) }),
  getRawInput: (id: string) =>
    request<{ projectId: string; status: ProjectStatus; ideaText: string; input: ProjectInput }>(
      `/api/projects/${encodeURIComponent(id)}`,
    ),
};
