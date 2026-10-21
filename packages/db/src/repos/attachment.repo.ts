import { AttachmentSchema, type Attachment } from '@go-ship/schemas';
import type { Db } from '../connection';

interface Row {
  id: string;
  project_id: string | null;
  owner_id: string | null;
  message_id: string | null;
  name: string;
  mime: string;
  size: number;
  path: string;
  status: string;
  error: string | null;
  extracted_text: string | null;
  created_at: string;
}

export interface StoredAttachment extends Attachment {
  ownerId: string | null;
  path: string;
  extractedText: string | null;
}

const toStored = (r: Row): StoredAttachment => ({
  ...AttachmentSchema.parse({
    id: r.id,
    projectId: r.project_id ?? '',
    messageId: r.message_id,
    name: r.name,
    mime: r.mime,
    size: r.size,
    status: r.status,
    error: r.error,
    preview: r.extracted_text ? r.extracted_text.slice(0, 200) : null,
    createdAt: r.created_at,
  }),
  ownerId: r.owner_id,
  path: r.path,
  extractedText: r.extracted_text,
});

/** Public shape (no server paths or full text). */
export const toPublicAttachment = (a: StoredAttachment): Attachment =>
  AttachmentSchema.parse({
    id: a.id,
    projectId: a.projectId,
    messageId: a.messageId,
    name: a.name,
    mime: a.mime,
    size: a.size,
    status: a.status,
    error: a.error,
    preview: a.preview,
    createdAt: a.createdAt,
  });

export const createAttachmentRepo = (db: Db) => ({
  insert(a: StoredAttachment): void {
    db.prepare(
      `INSERT INTO attachments (id, project_id, owner_id, message_id, name, mime, size, path, status, error, extracted_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      a.id,
      a.projectId || null,
      a.ownerId,
      a.messageId,
      a.name,
      a.mime,
      a.size,
      a.path,
      a.status,
      a.error,
      a.extractedText,
      a.createdAt,
    );
  },
  get(id: string): StoredAttachment | null {
    const r = db
      .prepare('SELECT * FROM attachments WHERE id = ? AND removed_at IS NULL')
      .get(id) as Row | undefined;
    return r ? toStored(r) : null;
  },
  /** Links uploaded files to the message (and project) they were sent with. */
  attach(ids: string[], projectId: string, messageId: string): void {
    const stmt = db.prepare('UPDATE attachments SET project_id = ?, message_id = ? WHERE id = ?');
    for (const id of ids) stmt.run(projectId, messageId, id);
  },
  list(projectId: string): StoredAttachment[] {
    return (
      db
        .prepare(
          'SELECT * FROM attachments WHERE project_id = ? AND removed_at IS NULL ORDER BY created_at, rowid',
        )
        .all(projectId) as unknown as Row[]
    ).map(toStored);
  },
  remove(id: string, at: string): void {
    db.prepare('UPDATE attachments SET removed_at = ? WHERE id = ?').run(at, id);
  },
  countForProject(projectId: string): number {
    return (
      db
        .prepare(
          'SELECT COUNT(*) AS n FROM attachments WHERE project_id = ? AND removed_at IS NULL',
        )
        .get(projectId) as {
        n: number;
      }
    ).n;
  },
});
export type AttachmentRepo = ReturnType<typeof createAttachmentRepo>;
