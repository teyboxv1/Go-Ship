import { FollowUpSchema, type FollowUp } from '@go-ship/schemas';
import type { Db } from '../connection';

/** Iteration history per project (oldest first). */
export const createFollowUpRepo = (db: Db) => ({
  insert(f: FollowUp): void {
    db.prepare('INSERT INTO follow_ups (id, project_id, json, created_at) VALUES (?, ?, ?, ?)').run(
      f.id,
      f.projectId,
      JSON.stringify(f),
      f.createdAt,
    );
  },
  list(projectId: string): FollowUp[] {
    return (
      db
        .prepare('SELECT json FROM follow_ups WHERE project_id = ? ORDER BY created_at, rowid')
        .all(projectId) as { json: string }[]
    ).map((r) => FollowUpSchema.parse(JSON.parse(r.json)));
  },
});
export type FollowUpRepo = ReturnType<typeof createFollowUpRepo>;
