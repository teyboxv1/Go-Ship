import type { DesignChooseInput, DesignOption, DesignSystem } from '@go-ship/schemas';
import { request } from './http';

export type DesignOverrides = NonNullable<DesignChooseInput['overrides']>;

const url = (id: string) => `/api/projects/${encodeURIComponent(id)}/design`;

export const designApi = {
  options: (id: string) => request<{ options: DesignOption[]; current: DesignSystem }>(url(id)),
  choose: (id: string, optionId: string, overrides: DesignOverrides = {}) =>
    request<{ design: DesignSystem }>(url(id), {
      method: 'POST',
      body: JSON.stringify({ optionId, overrides }),
    }),
};
