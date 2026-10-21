import { z } from 'zod';
import { IdSchema } from './common.schema';
import { LanguageSchema, UserProjectTypeSchema } from './project.schema';

export const MESSAGE_MAX_CHARS = 10_000;
export const MAX_ATTACHMENTS_PER_PROJECT = 10;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_URLS_PER_MESSAGE = 5;

export const ATTACHMENT_TYPES = {
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/webp': 'image',
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/plain': 'text',
  'text/markdown': 'text',
} as const;
export const ATTACHMENT_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'webp',
  'pdf',
  'docx',
  'txt',
  'md',
] as const;

/** One chat message. User text is stored verbatim; edits keep the original. */
export const MessageSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  originalText: z.string().nullable().default(null),
  attachmentIds: z.array(IdSchema).default([]),
  urls: z.array(z.string()).default([]),
  /** Assistant acknowledgments: which user message they were based on + suggested type. */
  basedOnMessageId: z.string().nullable().default(null),
  suggestedProjectType: UserProjectTypeSchema.nullable().default(null),
  createdAt: z.string(),
  editedAt: z.string().nullable().default(null),
});
export type Message = z.infer<typeof MessageSchema>;

export const ReferenceSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  messageId: IdSchema,
  url: z.string(),
  status: z.enum(['pending', 'ok', 'failed']),
  title: z.string().nullable().default(null),
  excerpt: z.string().nullable().default(null),
  error: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type Reference = z.infer<typeof ReferenceSchema>;

export const AttachmentSchema = z.object({
  id: IdSchema,
  /** Empty until the file is sent with a message. */
  projectId: z.string(),
  messageId: z.string().nullable().default(null),
  name: z.string(),
  mime: z.string(),
  size: z.number().int(),
  status: z.enum(['processed', 'failed']),
  error: z.string().nullable().default(null),
  /** Short preview of extracted text (full text stays server-side). */
  preview: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

const MessageTextSchema = z
  .string()
  .max(
    MESSAGE_MAX_CHARS,
    `Message is longer than ${MESSAGE_MAX_CHARS} characters — split it into two messages`,
  );

export const StartProjectInputSchema = z
  .object({
    text: MessageTextSchema.default(''),
    attachmentIds: z.array(IdSchema).max(MAX_ATTACHMENTS_PER_PROJECT).default([]),
    projectType: UserProjectTypeSchema.optional(),
    language: LanguageSchema.optional(),
  })
  .refine((v) => v.text.trim().length > 0 || v.attachmentIds.length > 0, {
    message: 'Describe your idea or attach a file',
    path: ['text'],
  });
export type StartProjectInput = z.input<typeof StartProjectInputSchema>;

export const AddMessageInputSchema = z
  .object({
    projectId: IdSchema,
    text: MessageTextSchema.default(''),
    attachmentIds: z.array(IdSchema).max(MAX_ATTACHMENTS_PER_PROJECT).default([]),
  })
  .refine((v) => v.text.trim().length > 0 || v.attachmentIds.length > 0, {
    message: 'Write something or attach a file',
    path: ['text'],
  });

export const EditMessageInputSchema = z.object({
  projectId: IdSchema,
  messageId: IdSchema,
  text: MessageTextSchema.refine((t) => t.trim().length > 0, 'Message cannot be empty'),
});

export const SetProjectTypeInputSchema = z.object({
  projectId: IdSchema,
  projectType: UserProjectTypeSchema,
});
export const SetLanguageInputSchema = z.object({ projectId: IdSchema, language: LanguageSchema });

/** Arabic if most letters are Arabic script. */
export function detectLanguage(text: string): 'en' | 'ar' {
  const arabic = (text.match(/[؀-ۿ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabic > latin ? 'ar' : 'en';
}

const URL_RE = /\bhttps?:\/\/[^\s<>"'()]+[^\s<>"'().,;:!?]/gi;
/** URLs found in a message (deduplicated, capped). */
export const extractUrls = (text: string) =>
  [...new Set(text.match(URL_RE) ?? [])].slice(0, MAX_URLS_PER_MESSAGE);
