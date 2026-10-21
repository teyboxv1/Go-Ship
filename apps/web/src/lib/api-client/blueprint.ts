import { request } from './http';
import type { BlueprintState } from './types';

export const blueprintApi = {
  get: (id: string) => request<BlueprintState>(`/api/projects/${encodeURIComponent(id)}/blueprint`),
};
