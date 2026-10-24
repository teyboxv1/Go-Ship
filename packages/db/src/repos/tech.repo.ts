import { TechStateSchema, type TechState } from '@go-ship/schemas';
import type { Db } from '../connection';

/** Tech Grill state = the project's Technical Blueprint (one row per project, versioned in the JSON). */
export const createTechRepo = (db: Db) => ({
  get(projectId: string): TechState | null {
    const r = db.prepare('SELECT json FROM tech_states WHERE project_id = ?').get(projectId) as
      | { json: string }
      | undefined;
    return r ? TechStateSchema.parse(JSON.parse(r.json)) : null;
  },
  save(state: TechState, at: string): void {
    db.prepare(
      `INSERT INTO tech_states (project_id, json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(project_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
    ).run(state.projectId, JSON.stringify(state), at);
  },
});
export type TechRepo = ReturnType<typeof createTechRepo>;
