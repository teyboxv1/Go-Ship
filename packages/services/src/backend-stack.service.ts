import { DomainError, STACK_CHOICE } from '@go-ship/core';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { latestBackendPack } from './backend-pack.service';
import { logged, parseInput } from './shared';
import { loadTech, requireTechProject, saveTech } from './tech-context';
import { withUserDecision } from './tech-decision';

export const ChooseBackendStackInputSchema = z.object({
  projectId: z.string().min(1),
  stack: z.enum(['supabase', 'typescript', 'laravel']),
});

/**
 * A technical user's "change stack" on the Backend screen. Recorded like tech_customize — a user
 * decision for the `backend` area — so `selectStack` honours it on the next plan. The Technical
 * Blueprint stays confirmed: only the backend changes. Refused for non-technical users and for
 * stacks the tool cannot host.
 */
export function chooseBackendStack(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(ChooseBackendStackInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'backend',
      action: 'choose_backend_stack',
      projectId: input.projectId,
      input: raw,
      usesAi: false,
    },
    () => {
      const project = requireTechProject(ctx, input.projectId);
      const s = loadTech(ctx, project);
      if (s.detailLevel === 'non-technical')
        throw new DomainError(
          'INVALID_STATE',
          'Go Ship picks the backend stack for you. Switch the Tech Stack wording to technical to change it.',
        );
      const { pack } = latestBackendPack(ctx, { projectId: project.id });
      if (pack && !pack.stack.options.some((o) => o.target === input.stack))
        throw new DomainError(
          'VALIDATION',
          `Your AI coding tool cannot build a ${input.stack} backend.`,
        );
      const decisions = withUserDecision(ctx, project, s, 'backend', STACK_CHOICE[input.stack]);
      saveTech(ctx, { ...s, decisions });
      return { stack: input.stack };
    },
  );
}
