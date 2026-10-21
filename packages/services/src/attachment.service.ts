import { DomainError } from '@go-ship/core';
import { toPublicAttachment } from '@go-ship/db';
import { extractText, fileKind, looksLike } from '@go-ship/ingest';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_PROJECT,
  type Attachment,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, requireProject } from './shared';

export interface UploadInput {
  name: string;
  mime: string;
  bytes: Uint8Array;
  /** Optional: attach straight to an existing project (counts toward its limit). */
  projectId?: string;
}

/**
 * Validates and stores one file, extracting readable text. Unreadable files are kept with an error
 * so the user sees why (BR-10: a failed file never blocks other input).
 */
export function uploadAttachment(
  ctx: ServiceContext,
  input: UploadInput,
): Promise<{ attachment: Attachment }> {
  return logged(
    ctx,
    {
      stage: 'input',
      action: 'upload_attachment',
      projectId: input.projectId ?? null,
      input: { name: input.name, mime: input.mime, size: input.bytes.byteLength },
    },
    async () => {
      if (input.projectId) {
        requireProject(ctx, input.projectId);
        if (ctx.repos.attachments.countForProject(input.projectId) >= MAX_ATTACHMENTS_PER_PROJECT) {
          throw new DomainError(
            'VALIDATION',
            `A project can have up to ${MAX_ATTACHMENTS_PER_PROJECT} attachments`,
          );
        }
      }
      const name =
        [...input.name]
          .map((c) => (c < ' ' || c === '/' || c === '\\' ? '_' : c))
          .join('')
          .slice(0, 160) || 'file';
      const kind = fileKind(name, input.mime);
      if (!kind)
        throw new DomainError(
          'VALIDATION',
          'Unsupported file type. Use PNG, JPG, WEBP, PDF, DOCX, TXT or MD.',
        );
      if (input.bytes.byteLength === 0) throw new DomainError('VALIDATION', 'The file is empty');
      if (input.bytes.byteLength > MAX_ATTACHMENT_BYTES) {
        throw new DomainError(
          'VALIDATION',
          `Files can be up to ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB`,
        );
      }
      if (!looksLike(kind, input.bytes))
        throw new DomainError('VALIDATION', 'The file content does not match its type');

      const id = ctx.ids.next('att');
      const ext = name.split('.').pop() ?? kind;
      const path = await ctx.storage.save(
        ctx.storage.pathFor(ctx.actorId ?? 'local', id, ext),
        input.bytes,
      );
      let extractedText: string | null = null;
      let error: string | null = null;
      try {
        extractedText = await extractText(kind, input.bytes);
        if (kind !== 'image' && !extractedText?.trim())
          error = 'No readable text found in this file';
      } catch {
        error = 'This file could not be read';
      }
      const stored = {
        id,
        projectId: input.projectId ?? '',
        ownerId: ctx.actorId,
        messageId: null,
        name,
        mime: input.mime || `application/${kind}`,
        size: input.bytes.byteLength,
        status: error ? ('failed' as const) : ('processed' as const),
        error,
        preview: extractedText?.slice(0, 200) ?? null,
        createdAt: ctx.now(),
        path,
        extractedText,
      };
      ctx.repos.attachments.insert(stored);
      return { attachment: toPublicAttachment(stored) };
    },
  );
}

/** Attachments must belong to the current user and not be linked elsewhere. */
export function claimAttachments(ctx: ServiceContext, ids: string[], projectId: string) {
  for (const id of ids) {
    const a = ctx.repos.attachments.get(id);
    if (
      !a ||
      (ctx.actorId !== null && a.ownerId !== ctx.actorId) ||
      (a.projectId && a.projectId !== projectId)
    ) {
      throw new DomainError('NOT_FOUND', `Attachment ${id} not found`);
    }
  }
  if (ctx.repos.attachments.countForProject(projectId) + ids.length > MAX_ATTACHMENTS_PER_PROJECT) {
    throw new DomainError(
      'VALIDATION',
      `A project can have up to ${MAX_ATTACHMENTS_PER_PROJECT} attachments`,
    );
  }
}

export function removeAttachment(
  ctx: ServiceContext,
  raw: { projectId: string; attachmentId: string },
) {
  requireProject(ctx, raw.projectId);
  const a = ctx.repos.attachments.get(raw.attachmentId);
  if (!a || a.projectId !== raw.projectId)
    throw new DomainError('NOT_FOUND', 'Attachment not found');
  ctx.repos.attachments.remove(a.id, ctx.now());
  return { removed: a.id };
}
