import { BlueprintSchema, type Blueprint } from '@go-ship/schemas';
import type { Db } from '../connection';

/** Every save is a new version; old versions are kept for history. */
export const createBlueprintRepo = (db: Db) => ({
  save(bp: Blueprint, at: string): void {
    db.prepare(
      'INSERT INTO blueprints (project_id, version, json, created_at) VALUES (?, ?, ?, ?)',
    ).run(bp.projectId, bp.version, JSON.stringify(bp), at);
  },
  latest(projectId: string): Blueprint | null {
    const r = db
      .prepare('SELECT json FROM blueprints WHERE project_id = ? ORDER BY version DESC LIMIT 1')
      .get(projectId) as { json: string } | undefined;
    return r ? BlueprintSchema.parse(JSON.parse(r.json)) : null;
  },
  versions(projectId: string): number[] {
    return (
      db
        .prepare('SELECT version FROM blueprints WHERE project_id = ? ORDER BY version')
        .all(projectId) as {
        version: number;
      }[]
    ).map((r) => r.version);
  },
});
export type BlueprintRepo = ReturnType<typeof createBlueprintRepo>;
