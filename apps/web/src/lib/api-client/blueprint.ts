import type { BlueprintPatchInput, Project, StructureOp } from '@go-ship/schemas';
import { request } from './http';
import type { BlueprintState, EditResult, ProductBlueprint } from './types';

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}`;

export interface BlueprintEdit {
  patch?: BlueprintPatchInput;
  structure?: StructureOp[];
}

export const blueprintApi = {
  get: (id: string) => request<BlueprintState>(`${base(id)}/blueprint`),
  product: (id: string) => request<ProductBlueprint>(`${base(id)}/product-blueprint`),
  edit: (id: string, body: BlueprintEdit) =>
    request<EditResult>(`${base(id)}/blueprint`, { method: 'PATCH', body: JSON.stringify(body) }),
  continueToTechStack: (id: string, acknowledge = false) =>
    request<{ project: Project }>(`${base(id)}/tech-stack`, {
      method: 'POST',
      body: JSON.stringify({ acknowledge }),
    }),
};
