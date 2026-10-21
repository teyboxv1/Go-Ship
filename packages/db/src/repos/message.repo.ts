import { MessageSchema, type Message } from '@go-ship/schemas';
import type { Db } from '../connection';

interface Row {
  id: string;
  project_id: string;
  role: string;
  text: string;
  original_text: string | null;
  attachment_ids: string;
  urls: string;
  based_on_message_id: string | null;
  suggested_type: string | null;
  created_at: string;
  edited_at: string | null;
}

const toMessage = (r: Row): Message =>
  MessageSchema.parse({
    id: r.id,
    projectId: r.project_id,
    role: r.role,
    text: r.text,
    originalText: r.original_text,
    attachmentIds: JSON.parse(r.attachment_ids),
    urls: JSON.parse(r.urls),
    basedOnMessageId: r.based_on_message_id,
    suggestedProjectType: r.suggested_type,
    createdAt: r.created_at,
    editedAt: r.edited_at,
  });

export const createMessageRepo = (db: Db) => ({
  insert(m: Message): void {
    db.prepare(
      `INSERT INTO messages (id, project_id, role, text, original_text, attachment_ids, urls, based_on_message_id, suggested_type, created_at, edited_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      m.id,
      m.projectId,
      m.role,
      m.text,
      m.originalText,
      JSON.stringify(m.attachmentIds),
      JSON.stringify(m.urls),
      m.basedOnMessageId,
      m.suggestedProjectType,
      m.createdAt,
      m.editedAt,
    );
  },
  list(projectId: string): Message[] {
    return (
      db
        .prepare('SELECT * FROM messages WHERE project_id = ? ORDER BY created_at, rowid')
        .all(projectId) as unknown as Row[]
    ).map(toMessage);
  },
  /** Edits keep the very first version in original_text. */
  editText(id: string, text: string, urls: string[], at: string): void {
    db.prepare(
      'UPDATE messages SET original_text = COALESCE(original_text, text), text = ?, urls = ?, edited_at = ? WHERE id = ?',
    ).run(text, JSON.stringify(urls), at, id);
  },
});
export type MessageRepo = ReturnType<typeof createMessageRepo>;
