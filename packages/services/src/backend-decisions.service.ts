import {
  applyDecisions,
  applySignUpRoles,
  backendDecisionsView,
  DomainError,
  previewDecisions,
  type Actor,
} from '@go-ship/core';
import {
  BackendContractContentSchema,
  ConfirmDecisionsInputSchema,
  SetSignUpRolesInputSchema,
  type BackendContract,
  type OperationVerification,
} from '@go-ship/schemas';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';

/*
 * C2-E permission decisions: one service for the web app and the MCP tool (same validation, same
 * authorization). Only the project's editor may read or decide: the signed-in owner on the web,
 * or the owner's own machine for the local MCP tool (`actorId` null, as for every other service).
 * Who decided comes from the session, never from the request; app role names never authorize.
 * A decision makes a new revision; earlier revisions are never changed.
 */

export const BackendDecisionsInputSchema = z.object({ projectId: z.string().min(1) });

function stored(ctx: ServiceContext, projectId: string) {
  const row = ctx.repos.backendContracts.latestWithDraft(projectId);
  if (!row)
    throw new DomainError(
      'INVALID_STATE',
      'Plan the backend first: there is no backend contract to decide on.',
    );
  return row;
}

/** The last test run pasted into Build Check after this revision was made (never per case). */
function executedOf(ctx: ServiceContext, c: BackendContract): OperationVerification['executed'] {
  const runs = ctx.repos.backendChecks
    .list(c.projectId)
    .filter((k) => k.tests.source === 'imported' && k.createdAt >= c.createdAt);
  const last = runs.at(-1);
  if (!last || last.tests.total === 0) return 'not-recorded';
  return last.tests.failed > 0 ? 'suite-failed' : 'suite-passed';
}

/** The view of a stored revision; each choice's preview follows the stored history. */
const viewOf = (ctx: ServiceContext, c: BackendContract) =>
  backendDecisionsView(
    c,
    executedOf(ctx, c),
    ctx.repos.backendContracts.before(c.projectId, c.revision),
  );

/** The permissions of the current revision, with their states and each operation's evidence. */
export function backendDecisions(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(BackendDecisionsInputSchema, raw);
  const project = requireProject(ctx, input.projectId);
  return viewOf(ctx, stored(ctx, project.id).contract);
}

/**
 * C2 remediation: what a submission would change (fewer fields, several answers at once), worked
 * out by the code that saves it, on the revision the person saw. Same checks; nothing is saved.
 */
export function previewBackendDecisions(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(ConfirmDecisionsInputSchema, raw);
  const project = requireProject(ctx, input.projectId);
  const latest = stored(ctx, project.id).contract;
  const earlier = ctx.repos.backendContracts.before(project.id, latest.revision);
  return {
    projectId: project.id,
    revision: latest.revision,
    changes: previewDecisions(latest, earlier, input.decisions, input.revision),
  };
}

const actorOf = (ctx: ServiceContext, ownerId: string | null): Actor => ({
  by: ctx.actorId !== null ? `user:${ctx.actorId}` : `local-owner:${ownerId ?? 'this-machine'}`,
  at: ctx.now(),
  channel: ctx.actorId !== null ? 'web' : 'local',
});

/** Same inputs, same draft: only the person's decision differs (no AI, no recompile). */
function saveDecision(
  ctx: ServiceContext,
  row: ReturnType<typeof stored>,
  content: unknown,
): BackendContract {
  const latest = row.contract;
  const next: BackendContract = {
    ...BackendContractContentSchema.parse(content),
    projectId: latest.projectId,
    revision: latest.revision + 1,
    basis: latest.basis,
    createdAt: ctx.now(),
  };
  try {
    ctx.repos.backendContracts.insert(next, { draft: row.draft, aiBasis: row.aiBasis });
  } catch (e) {
    if (isConflict(e))
      throw new DomainError(
        'CONFLICT',
        'Someone else changed the backend at the same time. Reload and decide again.',
      );
    throw e;
  }
  return next;
}

const isConflict = (e: unknown) => /UNIQUE|PRIMARY KEY|constraint/i.test(String(e));

/** Confirm, narrow, deny or revoke permissions; returns what changed and the new state. */
export function confirmBackendDecisions(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(ConfirmDecisionsInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'backend',
      action: 'confirm_backend_decisions',
      projectId: input.projectId,
      input: raw,
    },
    () => {
      const project = requireProject(ctx, input.projectId);
      const row = stored(ctx, project.id);
      const latest = row.contract;
      const earlier = ctx.repos.backendContracts.before(project.id, latest.revision);
      const before = viewOf(ctx, latest);
      const out = applyDecisions(latest, earlier, input, actorOf(ctx, project.ownerId));
      if (!out.changed)
        return { changed: false, records: [], before: before.operations, ...before };
      const next = saveDecision(ctx, row, out.content);
      return {
        changed: true,
        records: out.records,
        before: before.operations,
        ...viewOf(ctx, next),
      };
    },
  );
}

/**
 * The owner's registration decision: the roles every new account gets (an empty list: none). Core
 * refuses a role that would give anyone who registers more than their own rows.
 */
export function setSignUpRoles(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(SetSignUpRolesInputSchema, raw);
  return logged(
    ctx,
    { stage: 'backend', action: 'set_sign_up_roles', projectId: input.projectId, input: raw },
    () => {
      const project = requireProject(ctx, input.projectId);
      const row = stored(ctx, project.id);
      const out = applySignUpRoles(row.contract, input, actorOf(ctx, project.ownerId));
      return {
        changed: out.changed,
        ...viewOf(ctx, out.changed ? saveDecision(ctx, row, out.content) : row.contract),
      };
    },
  );
}

/** The submission shapes, for the MCP tools' input schemas (same objects the service parses). */
export { ConfirmDecisionsInputSchema, SetSignUpRolesInputSchema };
