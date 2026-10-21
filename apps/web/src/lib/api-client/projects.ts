import type { Language, Message, Project, UserProjectType } from '@go-ship/schemas';
import { request } from './http';
import type { AnalyzeResult, Conversation } from './types';

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}`;
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

export const projectsApi = {
  list: () => request<{ projects: Project[] }>('/api/projects'),
  start: (body: {
    text: string;
    attachmentIds: string[];
    projectType?: UserProjectType;
    language?: Language;
  }) => request<{ project: Project; message: Message }>('/api/projects', post(body)),
  conversation: (id: string) => request<Conversation>(base(id)),
  update: (id: string, body: { projectType?: UserProjectType; language?: Language }) =>
    request<Conversation>(base(id), { method: 'PATCH', body: JSON.stringify(body) }),
  addMessage: (id: string, body: { text: string; attachmentIds: string[] }) =>
    request<{ message: Message }>(`${base(id)}/messages`, post(body)),
  editMessage: (id: string, messageId: string, text: string) =>
    request<{ message: Message }>(`${base(id)}/messages/${encodeURIComponent(messageId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ text }),
    }),
  analyze: (id: string) => request<AnalyzeResult>(`${base(id)}/analyze`, { method: 'POST' }),
  refine: (id: string) => request<{ project: Project }>(`${base(id)}/refine`, { method: 'POST' }),
  removeAttachment: (id: string, attachmentId: string) =>
    request<{ removed: string }>(`${base(id)}/attachments/${encodeURIComponent(attachmentId)}`, {
      method: 'DELETE',
    }),
};
