import { AnswerSchema, type Answer } from '@go-ship/schemas';
import type { Db } from '../connection';

interface Row {
  id: string;
  project_id: string;
  question_id: string;
  section: string;
  question_text: string;
  value: string;
  skipped: number;
  created_at: string;
}

export const createAnswerRepo = (db: Db) => ({
  insert(a: Answer): void {
    db.prepare(
      `INSERT INTO answers (id, project_id, question_id, section, question_text, value, skipped, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      a.id,
      a.projectId,
      a.questionId,
      a.section,
      a.questionText,
      a.value,
      a.skipped ? 1 : 0,
      a.createdAt,
    );
  },
  list(projectId: string): Answer[] {
    return (
      db
        .prepare('SELECT * FROM answers WHERE project_id = ? ORDER BY created_at, id')
        .all(projectId) as unknown as Row[]
    ).map((r) =>
      AnswerSchema.parse({
        id: r.id,
        projectId: r.project_id,
        questionId: r.question_id,
        section: r.section,
        questionText: r.question_text,
        value: r.value,
        skipped: r.skipped === 1,
        createdAt: r.created_at,
      }),
    );
  },
});
export type AnswerRepo = ReturnType<typeof createAnswerRepo>;
