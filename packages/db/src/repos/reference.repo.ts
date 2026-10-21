import { ReferenceSchema, type Reference } from '@go-ship/schemas';
import type { Db } from '../connection';

interface Row {
  id: string;
  project_id: string;
  message_id: string;
  url: string;
  status: string;
  title: string | null;
  excerpt: string | null;
  content: string | null;
  error: string | null;
  created_at: string;
}

const toRef = (r: Row): Reference =>
  ReferenceSchema.parse({
    id: r.id,
    projectId: r.project_id,
    messageId: r.message_id,
    url: r.url,
    status: r.status,
    title: r.title,
    excerpt: r.excerpt,
    error: r.error,
    createdAt: r.created_at,
  });

export const createReferenceRepo = (db: Db) => ({
  insert(r: Reference): void {
    db.prepare(
      `INSERT INTO url_references (id, project_id, message_id, url, status, title, excerpt, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      r.id,
      r.projectId,
      r.messageId,
      r.url,
      r.status,
      r.title,
      r.excerpt,
      r.error,
      r.createdAt,
    );
  },
  complete(
    id: string,
    result: {
      status: 'ok' | 'failed';
      title?: string | null;
      excerpt?: string | null;
      content?: string | null;
      error?: string | null;
    },
  ): void {
    db.prepare(
      'UPDATE url_references SET status = ?, title = ?, excerpt = ?, content = ?, error = ? WHERE id = ?',
    ).run(
      result.status,
      result.title ?? null,
      result.excerpt ?? null,
      result.content ?? null,
      result.error ?? null,
      id,
    );
  },
  list(projectId: string): Reference[] {
    return (
      db
        .prepare('SELECT * FROM url_references WHERE project_id = ? ORDER BY created_at, rowid')
        .all(projectId) as unknown as Row[]
    ).map(toRef);
  },
  /** Fetched page text for analysis (successful references only). */
  contents(projectId: string): { url: string; title: string | null; content: string }[] {
    return db
      .prepare(
        "SELECT url, title, content FROM url_references WHERE project_id = ? AND status = 'ok' AND content IS NOT NULL",
      )
      .all(projectId) as { url: string; title: string | null; content: string }[];
  },
  deleteForMessage(messageId: string): void {
    db.prepare('DELETE FROM url_references WHERE message_id = ?').run(messageId);
  },
});
export type ReferenceRepo = ReturnType<typeof createReferenceRepo>;
