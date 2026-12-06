import { securityUpdateOf, stackInfo } from '@go-ship/core';
import { z } from 'zod';
import { ensureBackendContract } from './backend-contract.service';
import { validateSql } from './backend-sql-gate';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';
import { isTechnical } from './tech-context';

export const PlanBackendInputSchema = z.object({
  projectId: z.string().min(1),
  /** Overrides the project's selected tool. */
  toolId: z.string().optional(),
});

/** MCP/API edge: plan the backend (target, reasons, blocked decisions, contract) for a project. */
export function planBackend(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(PlanBackendInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'backend',
      action: 'plan_backend',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    async () => {
      const contract = await ensureBackendContract(ctx, input.projectId, input.toolId);
      const project = requireProject(ctx, input.projectId);
      const tool = ctx.content.toolProfiles.find(
        (t) => t.id === (input.toolId ?? project.targetTool),
      );
      return {
        contract,
        ...(tool
          ? {
              stack: stackInfo(
                contract,
                ctx.content.backend.stackRules,
                project.language,
                tool,
                isTechnical(ctx, project),
              ),
            }
          : {}),
        history: ctx.repos.backendContracts.history(input.projectId),
        // C0 task 9: set when this revision was upgraded without AI and access narrowed.
        ...(securityUpdateOf(contract) ? { securityUpdate: securityUpdateOf(contract) } : {}),
        // C0 task 7: the migration and pgTAP run on a throwaway Postgres (local MCP only).
        sqlValidation: await validateSql(ctx, contract),
      };
    },
  );
}
