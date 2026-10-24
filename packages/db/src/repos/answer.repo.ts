import { AnswerSchema, type Answer } from '@go-ship/schemas';
import type { Db } from '../connection';

interface Row {
  id: string;
  project_id: string;
  question_id: string;
  kind: string;
  section: string;
  topic: string;
  question_text: string;
  value: string;
  skipped: number;
  created_at: string;
}

export const createAnswerRepo = (db: Db) => ({
  insert(a: Answer): void {
    db.prepare(
      `INSERT INTO answers (id, project_id, question_id, kind, section, topic, question_text, value, skipped, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      a.id,
      a.projectId,
      a.questionId,
      a.kind,
      a.section ?? '',
      a.topic ?? '',
      a.questionText,
      a.value,
      a.skipped ? 1 : 0,
      a.createdAt,
    );
  },
  /** Editing keeps the answer id so Blueprint items stay traceable to it. */
  update(id: string, value: string, skipped: boolean): void {
    db.prepare('UPDATE answers SET value = ?, skipped = ? WHERE id = ?').run(
      value,
      skipped ? 1 : 0,
      id,
    );
  },
  list(projectId: string): Answer[] {
    const rows = db
      .prepare('SELECT * FROM answers WHERE project_id = ? ORDER BY created_at, rowid')
      .all(projectId) as unknown as Row[];
    return rows.map((r) =>
      AnswerSchema.parse({
        id: r.id,
        projectId: r.project_id,
        questionId: r.question_id,
        kind: r.kind,
        section: r.section === '' ? null : r.section,
        topic: r.topic === '' ? null : r.topic,
        questionText: r.question_text,
        value: r.value,
        skipped: r.skipped === 1,
        createdAt: r.created_at,
      }),
    );
  },
});
export type AnswerRepo = ReturnType<typeof createAnswerRepo>;
