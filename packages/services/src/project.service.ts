import {
  detectLanguage,
  extractUrls,
  ProjectIdInputSchema,
  ProjectInputSchema,
  type Project,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';

/** Stage 1: store the user's input. The idea text is stored byte-for-byte as submitted. */
export function createProject(ctx: ServiceContext, raw: unknown): Promise<{ project: Project }> {
  return logged(
    ctx,
    { stage: 'input', action: 'create_project', projectId: null, input: raw },
    () => {
      const input = parseInput(ProjectInputSchema, raw);
      const at = ctx.now();
      const project: Project = {
        id: ctx.ids.next('prj'),
        ownerId: ctx.actorId,
        createdAt: at,
        updatedAt: at,
        status: 'input',
        input,
        language: detectLanguage(input.ideaText),
        projectTypeSource: 'user',
      };
      ctx.repos.transaction(() => {
        ctx.repos.projects.insert(project, input.ideaText);
        // The idea is also the first chat message, so the conversation view is complete.
        ctx.repos.messages.insert({
          id: ctx.ids.next('msg'),
          projectId: project.id,
          role: 'user',
          text: input.ideaText,
          originalText: null,
          attachmentIds: [],
          urls: extractUrls(input.ideaText),
          basedOnMessageId: null,
          suggestedProjectType: null,
          createdAt: at,
          editedAt: null,
        });
      });
      return { project };
    },
  );
}

export function getRawInput(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  const project = requireProject(ctx, projectId);
  return {
    projectId,
    status: project.status,
    ideaText: ctx.repos.projects.getRawIdea(projectId)!,
    input: project.input,
  };
}

export const listProjects = (ctx: ServiceContext) => ({
  projects: ctx.repos.projects.list(ctx.actorId),
});

export function getEventLog(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  requireProject(ctx, projectId);
  return { events: ctx.repos.events.list(projectId) };
}
