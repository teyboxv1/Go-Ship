import type { StepId } from '@go-ship/schemas';

/** Where each step lives. Idea and Grill Up share the workspace screen. */
export function stepHref(projectId: string, step: StepId): string {
  const base = `/projects/${encodeURIComponent(projectId)}`;
  const paths: Record<StepId, string> = {
    idea: `${base}?view=idea`,
    grill: `${base}?view=grill`,
    tech: `${base}/tech-stack`,
    design: `${base}/design`,
    prompt: `${base}/prompt`,
    build: `${base}/prompt#build`,
  };
  return paths[step];
}

export const homeHref = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/home`;
