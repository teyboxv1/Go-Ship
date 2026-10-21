import { DomainError } from '@go-ship/core';
import { toPublicAttachment } from '@go-ship/db';
import {
  AddMessageInputSchema,
  detectLanguage,
  EditMessageInputSchema,
  extractUrls,
  ProjectIdInputSchema,
  SetLanguageInputSchema,
  SetProjectTypeInputSchema,
  StartProjectInputSchema,
  type Message,
  type Project,
} from '@go-ship/schemas';
import { claimAttachments } from './attachment.service';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';

/** Stores a user message verbatim (plus its links and attachments). Analysis runs separately. */
function storeUserMessage(
  ctx: ServiceContext,
  projectId: string,
  text: string,
  attachmentIds: string[],
): Message {
  claimAttachments(ctx, attachmentIds, projectId);
  const at = ctx.now();
  const message: Message = {
    id: ctx.ids.next('msg'),
    projectId,
    role: 'user',
    text,
    originalText: null,
    attachmentIds,
    urls: extractUrls(text),
    basedOnMessageId: null,
    suggestedProjectType: null,
    createdAt: at,
    editedAt: null,
  };
  ctx.repos.transaction(() => {
    ctx.repos.messages.insert(message);
    ctx.repos.attachments.attach(attachmentIds, projectId, message.id);
    for (const url of message.urls) {
      ctx.repos.references.insert({
        id: ctx.ids.next('ref'),
        projectId,
        messageId: message.id,
        url,
        status: 'pending',
        title: null,
        excerpt: null,
        error: null,
        createdAt: at,
      });
    }
    ctx.repos.projects.touch(projectId, at);
  });
  return message;
}

/** Module 01: first message creates the project. No questions are asked here (BR-03). */
export function startProject(
  ctx: ServiceContext,
  raw: unknown,
): Promise<{ project: Project; message: Message }> {
  return logged(
    ctx,
    { stage: 'input', action: 'start_project', projectId: null, input: raw },
    () => {
      const input = parseInput(StartProjectInputSchema, raw);
      const at = ctx.now();
      const project: Project = {
        id: ctx.ids.next('prj'),
        ownerId: ctx.actorId,
        createdAt: at,
        updatedAt: at,
        status: 'input',
        language: input.language ?? detectLanguage(input.text),
        projectTypeSource: input.projectType ? 'user' : 'default',
        input: {
          name:
            input.language === 'ar' || detectLanguage(input.text) === 'ar'
              ? 'مشروع جديد'
              : 'New project',
          ideaText: input.text || '(see attachments)',
          projectType: input.projectType ?? 'not-sure',
          expertise: 'non-technical',
          existingProject: { hasExisting: false },
          referenceUrls: [],
        },
      };
      ctx.repos.projects.insert(project, input.text);
      const message = storeUserMessage(ctx, project.id, input.text, input.attachmentIds);
      return { project, message };
    },
  );
}

/** "Add More Details": another message in the same conversation (FR-07). */
export function addMessage(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(AddMessageInputSchema, raw);
  return logged(
    ctx,
    { stage: 'input', action: 'add_message', projectId: input.projectId, input: raw },
    () => {
      requireProject(ctx, input.projectId);
      return { message: storeUserMessage(ctx, input.projectId, input.text, input.attachmentIds) };
    },
  );
}

/** Edit a previous user message; the first version is kept (FR-10). Triggers re-analysis on next analyze. */
export function editMessage(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(EditMessageInputSchema, raw);
  return logged(
    ctx,
    { stage: 'input', action: 'edit_message', projectId: input.projectId, input: raw },
    () => {
      requireProject(ctx, input.projectId);
      const msg = ctx.repos.messages.list(input.projectId).find((m) => m.id === input.messageId);
      if (!msg || msg.role !== 'user') throw new DomainError('NOT_FOUND', 'Message not found');
      const at = ctx.now();
      const urls = extractUrls(input.text);
      ctx.repos.transaction(() => {
        ctx.repos.messages.editText(msg.id, input.text, urls, at);
        ctx.repos.references.deleteForMessage(msg.id);
        for (const url of urls) {
          ctx.repos.references.insert({
            id: ctx.ids.next('ref'),
            projectId: input.projectId,
            messageId: msg.id,
            url,
            status: 'pending',
            title: null,
            excerpt: null,
            error: null,
            createdAt: at,
          });
        }
        ctx.repos.projects.touch(input.projectId, at);
      });
      return { message: ctx.repos.messages.list(input.projectId).find((m) => m.id === msg.id)! };
    },
  );
}

/** User's explicit choice always wins over AI suggestions (BR-09). */
export function setProjectType(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(SetProjectTypeInputSchema, raw);
  const project = requireProject(ctx, input.projectId);
  ctx.repos.projects.updateInput(
    project.id,
    { ...project.input, projectType: input.projectType },
    ctx.now(),
    'user',
  );
  return { project: requireProject(ctx, project.id) };
}

/** Interface/AI language. Never changes what the user wrote (BR-11). */
export function setLanguage(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(SetLanguageInputSchema, raw);
  requireProject(ctx, input.projectId);
  ctx.repos.projects.setLanguage(input.projectId, input.language, ctx.now());
  return { project: requireProject(ctx, input.projectId) };
}

/** Everything the Input screen shows: messages, links (with status), attachments. */
export function getConversation(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  const project = requireProject(ctx, projectId);
  const messages = ctx.repos.messages.list(projectId);
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const lastAck = [...messages].reverse().find((m) => m.role === 'assistant');
  return {
    project,
    messages,
    references: ctx.repos.references.list(projectId),
    attachments: ctx.repos.attachments.list(projectId).map(toPublicAttachment),
    /** True when the newest user input has not been analyzed yet. */
    analysisPending:
      !!lastUser &&
      (lastAck?.basedOnMessageId !== lastUser.id ||
        (lastUser.editedAt ?? '') > (lastAck?.createdAt ?? '')),
  };
}
