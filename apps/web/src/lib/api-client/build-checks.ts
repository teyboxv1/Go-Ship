import type { BuildCheck } from '@go-ship/schemas';
import { request } from './http';

export const buildChecksApi = {
  list: (id: string) =>
    request<{ checks: BuildCheck[]; lastPassedPhase: number }>(
      `/api/projects/${encodeURIComponent(id)}/build-checks`,
    ),
};
