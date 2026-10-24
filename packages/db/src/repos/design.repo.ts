import { DesignSystemSchema, type DesignSystem } from '@go-ship/schemas';
import type { Db } from '../connection';

/** The design system the user chose for a project (one row per project). */
export const createDesignRepo = (db: Db) => ({
  get(projectId: string): DesignSystem | null {
    const r = db.prepare('SELECT json FROM designs WHERE project_id = ?').get(projectId) as
      { json: string } | undefined;
    return r ? DesignSystemSchema.parse(JSON.parse(r.json)) : null;
  },
  save(design: DesignSystem, at: string): void {
    db.prepare(
      `INSERT INTO designs (project_id, json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(project_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
    ).run(design.projectId, JSON.stringify(design), at);
  },
});
export type DesignRepo = ReturnType<typeof createDesignRepo>;
