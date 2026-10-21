import { request } from './http';
import type { AnswerRoundResult, RoundAnswer, RoundResult } from './types';

const base = (id: string) => `/api/projects/${encodeURIComponent(id)}/grill`;

export const grillApi = {
  round: (id: string, deeper = false) =>
    request<RoundResult>(`${base(id)}${deeper ? '?deeper=1' : ''}`),
  answer: (id: string, answers: RoundAnswer[]) =>
    request<AnswerRoundResult>(`${base(id)}/answers`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),
  edit: (id: string, answerId: string, value: string) =>
    request<AnswerRoundResult>(`${base(id)}/answers/${encodeURIComponent(answerId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ value }),
    }),
};
