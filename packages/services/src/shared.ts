import { AiError, isAiNotConfigured, isHostAiRequest } from '@go-ship/ai';
import { DomainError } from '@go-ship/core';
import type { Project } from '@go-ship/schemas';
import type { z } from 'zod';
import type { ServiceContext } from './context';

export function parseInput<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const issues = r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new DomainError(
      'VALIDATION',
      issues.map((i) => `${i.path || 'input'}: ${i.message}`).join('; '),
      issues,
    );
  }
  return r.data;
}

/** Loads a project the current user may access. Other users' projects look like they do not exist. */
export function requireProject(ctx: ServiceContext, projectId: string): Project {
  const p = ctx.repos.projects.get(projectId);
  if (!p || (ctx.actorId !== null && p.ownerId !== ctx.actorId)) {
    throw new DomainError('NOT_FOUND', `Project ${projectId} not found`);
  }
  return p;
}

export function requireBlueprint(ctx: ServiceContext, projectId: string) {
  const bp = ctx.repos.blueprints.latest(projectId);
  if (!bp) throw new DomainError('INVALID_STATE', 'No Blueprint yet — run extract_blueprint first');
  return bp;
}

/** Runs an action and writes it to the event log (success or failure). */
export async function logged<T>(
  ctx: ServiceContext,
  meta: {
    stage: string;
    action: string;
    projectId: string | null;
    input: unknown;
    usesAi?: boolean;
  },
  fn: () => Promise<T> | T,
): Promise<T> {
  const started = performance.now();
  const write = (ok: boolean, output: unknown, projectId: string | null) => {
    try {
      ctx.repos.events.insert({
        id: ctx.ids.next('evt'),
        projectId,
        stage: meta.stage,
        action: meta.action,
        input: meta.input,
        output,
        ok,
        model: meta.usesAi ? ctx.ai.model : null,
        durationMs: performance.now() - started,
        createdAt: ctx.now(),
      });
    } catch {
      /* logging must never break the action (e.g. unknown project FK) */
    }
  };
  try {
    const out = await fn();
    const pid = meta.projectId ?? (out as { project?: { id?: string } })?.project?.id ?? null;
    write(true, out, pid);
    return out;
  } catch (e) {
    const err = isHostAiRequest(e)
      ? new DomainError('AI_HOST_REQUIRED', e.message, {
          requestId: e.requestId,
          task: e.task,
          prompt: e.prompt,
          schema: e.jsonSchema,
        })
      : isAiNotConfigured(e)
        ? new DomainError('AI_NOT_CONFIGURED', e.message)
        : e instanceof AiError
          ? new DomainError('AI_FAILURE', e.message, { cause: String(e.cause ?? '') })
          : e;
    write(false, { error: (err as Error).message }, meta.projectId);
    throw err;
  }
}
