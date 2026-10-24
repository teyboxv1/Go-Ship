import { QuestionSchema } from '@go-ship/schemas';
import { z } from 'zod';
import type { Db } from '../connection';

/** Stored question = what the user saw + where its answer goes. */
export const StoredQuestionSchema = QuestionSchema.extend({
  mapsTo: z.string().nullable().default(null),
  round: z.number().int(),
});
export type StoredQuestion = z.infer<typeof StoredQuestionSchema>;

export const createGrillQuestionRepo = (db: Db) => ({
  /** A question asked again in the same project (e.g. after being discarded) is re-opened. */
  insertRound(projectId: string, questions: StoredQuestion[], at: string): void {
    const stmt = db.prepare(
      "INSERT OR REPLACE INTO grill_questions (id, project_id, round, json, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)",
    );
    for (const q of questions) stmt.run(q.id, projectId, q.round, JSON.stringify(q), at);
  },
  /** Questions of the current round that are not answered yet. */
  open(projectId: string): StoredQuestion[] {
    return (
      db
        .prepare(
          "SELECT json FROM grill_questions WHERE project_id = ? AND status = 'open' ORDER BY rowid",
        )
        .all(projectId) as { json: string }[]
    ).map((r) => StoredQuestionSchema.parse(JSON.parse(r.json)));
  },
  get(projectId: string, id: string): StoredQuestion | null {
    const r = db
      .prepare('SELECT json FROM grill_questions WHERE project_id = ? AND id = ?')
      .get(projectId, id) as
      { json: string } | undefined;
    return r ? StoredQuestionSchema.parse(JSON.parse(r.json)) : null;
  },
  close(projectId: string, id: string): void {
    db.prepare(
      "UPDATE grill_questions SET status = 'answered' WHERE project_id = ? AND id = ?",
    ).run(projectId, id);
  },
  /** Drop one open question that became unnecessary (e.g. resolved by a Blueprint edit — FR-10). */
  discard(projectId: string, id: string): void {
    db.prepare(
      "UPDATE grill_questions SET status = 'discarded' WHERE project_id = ? AND id = ? AND status = 'open'",
    ).run(projectId, id);
  },
  /** Drop unanswered questions (e.g. the context changed and they may be stale). */
  discardOpen(projectId: string): void {
    db.prepare(
      "UPDATE grill_questions SET status = 'discarded' WHERE project_id = ? AND status = 'open'",
    ).run(projectId);
  },
  lastRound(projectId: string): number {
    return (
      (
        db
          .prepare('SELECT MAX(round) AS r FROM grill_questions WHERE project_id = ?')
          .get(projectId) as { r: number | null }
      ).r ?? 0
    );
  },
});
export type GrillQuestionRepo = ReturnType<typeof createGrillQuestionRepo>;
