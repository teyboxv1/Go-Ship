import { BackendCheckSchema, type BackendCheck } from '@go-ship/schemas';
import type { Db } from '../connection';

/** Backend Build Check results, newest first. */
export const createBackendCheckRepo = (db: Db) => ({
  insert(c: BackendCheck): void {
    db.prepare(
      'INSERT INTO backend_checks (id, project_id, phase, passed, json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(c.id, c.projectId, c.phase, c.passed ? 1 : 0, JSON.stringify(c), c.createdAt);
  },
  list(projectId: string): BackendCheck[] {
    const rows = db
      .prepare(
        'SELECT json FROM backend_checks WHERE project_id = ? ORDER BY created_at DESC, rowid DESC',
      )
      .all(projectId) as { json: string }[];
    return rows.map((r) => BackendCheckSchema.parse(JSON.parse(r.json)));
  },
  /** Highest backend phase that passed (0 = none). */
  lastPassedPhase(projectId: string): number {
    const r = db
      .prepare('SELECT MAX(phase) AS p FROM backend_checks WHERE project_id = ? AND passed = 1')
      .get(projectId) as { p: number | null };
    return r.p ?? 0;
  },
});
export type BackendCheckRepo = ReturnType<typeof createBackendCheckRepo>;
