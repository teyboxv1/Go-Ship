import { BackendContractSchema, type BackendContract } from '@go-ship/schemas';
import type { Db } from '../connection';

/** Backend Contract revisions per project; the newest is the current one. Never updated in place. */
export const createBackendContractRepo = (db: Db) => ({
  latest(projectId: string): BackendContract | null {
    const r = db
      .prepare(
        'SELECT json FROM backend_contracts WHERE project_id = ? ORDER BY revision DESC LIMIT 1',
      )
      .get(projectId) as { json: string } | undefined;
    return r ? BackendContractSchema.parse(JSON.parse(r.json)) : null;
  },
  /** Revision numbers and when each was made, newest first. */
  history(projectId: string): { revision: number; basis: string; createdAt: string }[] {
    return db
      .prepare(
        'SELECT revision, basis, created_at AS createdAt FROM backend_contracts WHERE project_id = ? ORDER BY revision DESC',
      )
      .all(projectId) as { revision: number; basis: string; createdAt: string }[];
  },
  insert(c: BackendContract): void {
    db.prepare(
      'INSERT INTO backend_contracts (project_id, revision, basis, json, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(c.projectId, c.revision, c.basis, JSON.stringify(c), c.createdAt);
  },
});
export type BackendContractRepo = ReturnType<typeof createBackendContractRepo>;
