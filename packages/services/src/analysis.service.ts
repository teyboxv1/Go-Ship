import {
  applyPatch,
  cleanProjectName,
  DomainError,
  mergeAnalysis,
  settledTexts,
} from '@go-ship/core';
import { ProjectIdInputSchema, type Message } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { getConversation } from './input.service';
import { logged, parseInput, requireProject } from './shared';

const MAX_IMAGES = 5;
/** Placeholder names given at creation; the analysis replaces them with a real name. */
const DEFAULT_NAMES = ['New project', 'مشروع جديد'];

/** Fetch links that were not analyzed yet. Failures are stored as warnings, never thrown (BR-10). */
async function resolvePendingReferences(ctx: ServiceContext, projectId: string) {
  const pending = ctx.repos.references.list(projectId).filter((r) => r.status === 'pending');
  await Promise.all(
    pending.map(async (r) => {
      const res = await ctx.fetchUrl(r.url);
      ctx.repos.references.complete(
        r.id,
        res.status === 'ok'
          ? { status: 'ok', title: res.title, excerpt: res.excerpt, content: res.content }
          : { status: 'failed', error: res.error },
      );
    }),
  );
}

async function supportingMaterial(ctx: ServiceContext, projectId: string) {
  const references = ctx.repos.references
    .contents(projectId)
    .map((r) => ({ label: `Web page: ${r.title ?? r.url} (${r.url})`, text: r.content }));
  const files = ctx.repos.attachments.list(projectId).filter((a) => a.status === 'processed');
  const docs = files
    .filter((a) => a.extractedText)
    .map((a) => ({ label: `Attached file: ${a.name}`, text: a.extractedText! }));
  const images = await Promise.all(
    files
      .filter((a) => a.mime.startsWith('image/'))
      .slice(0, MAX_IMAGES)
      .map(async (a) => ({
        name: a.name,
        mime: a.mime,
        base64: (await ctx.storage.read(a.path)).toString('base64'),
      })),
  );
  return { references: [...references, ...docs], images };
}

/**
 * FR-05/06: analyze everything the user sent so far, update the Blueprint, post a short acknowledgment.
 * No questions are asked. If the user sends/edits a message while this runs, the result is discarded (stale).
 */
export function analyzeProject(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return logged(
    ctx,
    { stage: 'input', action: 'analyze_project', projectId, input: raw, usesAi: true },
    async () => {
      const project = requireProject(ctx, projectId);
      const userMessages = ctx.repos.messages.list(projectId).filter((m) => m.role === 'user');
      const last = userMessages.at(-1);
      if (!last)
        throw new DomainError('INVALID_STATE', 'Nothing to analyze yet — send a message first');
      const snapshot = `${last.id}|${userMessages.map((m) => m.editedAt ?? '').join(',')}`;

      await resolvePendingReferences(ctx, projectId);
      const material = await supportingMaterial(ctx, projectId);
      const prev = ctx.repos.blueprints.latest(projectId);
      const out = await ctx.ai.analyzeInput({
        language: project.language,
        projectName: DEFAULT_NAMES.includes(project.input.name) ? '' : project.input.name,
        projectType: project.input.projectType,
        typeSource: project.projectTypeSource,
        messages: userMessages.map((m) => m.text),
        references: material.references,
        images: material.images,
        confirmed: settledTexts(prev),
      });

      const nowUsers = ctx.repos.messages.list(projectId).filter((m) => m.role === 'user');
      const nowSnapshot = `${nowUsers.at(-1)?.id}|${nowUsers.map((m) => m.editedAt ?? '').join(',')}`;
      if (nowSnapshot !== snapshot)
        return { stale: true as const, ...getConversation(ctx, { projectId }) };

      let blueprint = mergeAnalysis(prev, projectId, out.extraction, ctx.ids);
      if (out.conflicts.length) {
        blueprint = applyPatch(
          blueprint,
          {
            add: out.conflicts.map((text) => ({
              section: 'openQuestions' as const,
              item: { text, source: 'inferred' as const, tag: 'conflict' as const },
            })),
            update: [],
            remove: [],
          },
          ctx.ids,
        ).blueprint;
        blueprint.version = (prev?.version ?? 0) + 1;
      }
      const at = ctx.now();
      const ack: Message = {
        id: ctx.ids.next('msg'),
        projectId,
        role: 'assistant',
        text: out.acknowledgment,
        originalText: null,
        attachmentIds: [],
        urls: [],
        basedOnMessageId: last.id,
        suggestedProjectType: out.suggestedProjectType,
        createdAt: at,
        editedAt: null,
      };
      const userChoseType = project.projectTypeSource === 'user';
      ctx.repos.transaction(() => {
        ctx.repos.blueprints.save(blueprint, at);
        ctx.repos.messages.insert(ack);
        ctx.repos.projects.updateInput(
          projectId,
          {
            ...project.input,
            name: cleanProjectName(out.projectName) || project.input.name,
            expertise: out.expertise,
            projectType: userChoseType ? project.input.projectType : out.suggestedProjectType,
          },
          at,
          userChoseType ? 'user' : 'ai',
        );
        if (project.status === 'input') ctx.repos.projects.setStatus(projectId, 'extracted', at);
        // New information can make unanswered Grill Up questions stale.
        if (project.status === 'grilling' || project.status === 'confirmed')
          ctx.repos.grillQuestions.discardOpen(projectId);
      });
      return {
        stale: false as const,
        acknowledgment: ack,
        blueprint,
        ...getConversation(ctx, { projectId }),
      };
    },
  );
}

/** FR-08: the user explicitly chooses to start Grill Up (BR-05). Pending input is analyzed first. */
export function refineIdea(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return logged(ctx, { stage: 'input', action: 'refine_idea', projectId, input: raw }, async () => {
    if (getConversation(ctx, { projectId }).analysisPending) {
      const r = await analyzeProject(ctx, { projectId });
      if (r.stale)
        throw new DomainError('CONFLICT', 'New input arrived while analyzing — try again');
    }
    const project = requireProject(ctx, projectId);
    if (project.status === 'input' || project.status === 'extracted') {
      ctx.repos.projects.setStatus(projectId, 'confirmed', ctx.now());
    }
    return { project: requireProject(ctx, projectId) };
  });
}
