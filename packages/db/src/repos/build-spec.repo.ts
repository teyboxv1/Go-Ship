import { BuildSpecSchema, type BuildSpec } from '@go-ship/schemas';
import type { Db } from '../connection';

/** The latest build spec per project (replaced when the Blueprint or decisions change). */
export const createBuildSpecRepo = (db: Db) => ({
  get(projectId: string): BuildSpec | null {
    const r = db.prepare('SELECT json FROM build_specs WHERE project_id = ?').get(projectId) as
      { json: string } | undefined;
    return r ? BuildSpecSchema.parse(JSON.parse(r.json)) : null;
  },
  save(s: BuildSpec): void {
    db.prepare(
      `INSERT INTO build_specs (project_id, basis, json, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(project_id) DO UPDATE SET basis = excluded.basis, json = excluded.json, created_at = excluded.created_at`,
    ).run(s.projectId, s.basis, JSON.stringify(s), s.createdAt);
  },
});
export type BuildSpecRepo = ReturnType<typeof createBuildSpecRepo>;
