import type { Db } from '../connection';

/** Build phases the user marked as done (phase numbers start at 1). */
export const createPhaseMarkRepo = (db: Db) => ({
  list(projectId: string): number[] {
    const rows = db
      .prepare('SELECT phase FROM phase_marks WHERE project_id = ? ORDER BY phase')
      .all(projectId) as { phase: number }[];
    return rows.map((r) => r.phase);
  },
  set(projectId: string, phase: number, done: boolean, at: string): void {
    if (done)
      db.prepare(
        'INSERT INTO phase_marks (project_id, phase, done_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      ).run(projectId, phase, at);
    else
      db.prepare('DELETE FROM phase_marks WHERE project_id = ? AND phase = ?').run(
        projectId,
        phase,
      );
  },
});
export type PhaseMarkRepo = ReturnType<typeof createPhaseMarkRepo>;
