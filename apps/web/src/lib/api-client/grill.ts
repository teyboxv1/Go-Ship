import { request } from './http';
import type { AnswerResult, NextQuestionResult } from './types';

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}/grill`;

export const grillApi = {
  next: (id: string, deeper = false) =>
    request<NextQuestionResult>(`${base(id)}/next${deeper ? '?deeper=1' : ''}`),
  answer: (id: string, body: { questionId: string; value?: string; skip?: boolean }) =>
    request<AnswerResult>(`${base(id)}/answers`, { method: 'POST', body: JSON.stringify(body) }),
  edit: (id: string, answerId: string, body: { value?: string; skip?: boolean }) =>
    request<AnswerResult>(`${base(id)}/answers/${encodeURIComponent(answerId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};
