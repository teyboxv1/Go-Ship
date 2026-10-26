import { BuildCheckSchema, type BuildCheck } from '@go-ship/schemas';
import type { Db } from '../connection';

/** Build-check history per project (oldest first). */
export const createBuildCheckRepo = (db: Db) => ({
  insert(c: BuildCheck): void {
    db.prepare(
      'INSERT INTO build_checks (id, project_id, phase, passed, json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(c.id, c.projectId, c.phase, c.passed ? 1 : 0, JSON.stringify(c), c.createdAt);
  },
  list(projectId: string): BuildCheck[] {
    return (
      db
        .prepare('SELECT json FROM build_checks WHERE project_id = ? ORDER BY created_at, rowid')
        .all(projectId) as { json: string }[]
    ).map((r) => BuildCheckSchema.parse(JSON.parse(r.json)));
  },
  /** Highest phase number that passed (0 = none). */
  /** Phases that passed at least one build check. */
  passedPhases(projectId: string): number[] {
    const rows = db
      .prepare(
        'SELECT DISTINCT phase FROM build_checks WHERE project_id = ? AND passed = 1 ORDER BY phase',
      )
      .all(projectId) as { phase: number }[];
    return rows.map((r) => r.phase);
  },
  lastPassedPhase(projectId: string): number {
    return (
      (
        db
          .prepare('SELECT MAX(phase) AS p FROM build_checks WHERE project_id = ? AND passed = 1')
          .get(projectId) as { p: number | null }
      ).p ?? 0
    );
  },
});
export type BuildCheckRepo = ReturnType<typeof createBuildCheckRepo>;
