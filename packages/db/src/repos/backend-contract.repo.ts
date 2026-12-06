import {
  StoredContractDraftSchema,
  type BackendContract,
  type StoredContractDraft,
} from '@go-ship/schemas';
import type { Db } from '../connection';

/** What C1 stores beside a revision: its draft and AI basis (null for rows stored before C1). */
export interface ContractRowMeta {
  draft: StoredContractDraft | null;
  aiBasis: string | null;
}

interface Row {
  json: string;
  draft: string | null;
  ai_basis: string | null;
}

const draftOf = (r: Row) =>
  r.draft === null ? null : StoredContractDraftSchema.parse(JSON.parse(r.draft));

/**
 * Reads a stored row of any contract version as the current version (C1: core's composed reader,
 * injected because this package does not depend on core). Stored JSON is never rewritten.
 */
export type ReadStoredContract = (raw: unknown) => BackendContract;

/** Backend Contract revisions per project; the newest is the current one. Never updated in place. */
export const createBackendContractRepo = (db: Db, read: ReadStoredContract) => {
  /** The newest revision with its stored draft and AI basis. */
  const latestWithDraft = (
    projectId: string,
  ): ({ contract: BackendContract } & ContractRowMeta) | null => {
    const r = db
      .prepare(
        'SELECT json, draft, ai_basis FROM backend_contracts WHERE project_id = ? ORDER BY revision DESC LIMIT 1',
      )
      .get(projectId) as Row | undefined;
    if (!r) return null;
    return {
      contract: read(JSON.parse(r.json)),
      draft: draftOf(r),
      aiBasis: r.ai_basis,
    };
  };
  return {
    latestWithDraft,
    latest: (projectId: string): BackendContract | null =>
      latestWithDraft(projectId)?.contract ?? null,
    /** Revision numbers and when each was made, newest first. */
    history(projectId: string): { revision: number; basis: string; createdAt: string }[] {
      return db
        .prepare(
          'SELECT revision, basis, created_at AS createdAt FROM backend_contracts WHERE project_id = ? ORDER BY revision DESC',
        )
        .all(projectId) as { revision: number; basis: string; createdAt: string }[];
    },
    /**
     * Every revision before `revision`, oldest first: the record of what Go Ship generated earlier
     * (the security update drops only objects these revisions named).
     */
    before(projectId: string, revision: number): BackendContract[] {
      const rows = db
        .prepare(
          'SELECT json FROM backend_contracts WHERE project_id = ? AND revision < ? ORDER BY revision ASC',
        )
        .all(projectId, revision) as { json: string }[];
      return rows.map((r) => read(JSON.parse(r.json)));
    },
    /** A new revision. Without `meta` it is stored like a row from before C1 (no draft, no AI basis). */
    insert(c: BackendContract, meta: ContractRowMeta = { draft: null, aiBasis: null }): void {
      db.prepare(
        'INSERT INTO backend_contracts (project_id, revision, basis, json, created_at, draft, ai_basis, contract_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        c.projectId,
        c.revision,
        c.basis,
        JSON.stringify(c),
        c.createdAt,
        meta.draft ? JSON.stringify(StoredContractDraftSchema.parse(meta.draft)) : null,
        meta.aiBasis,
        c.version,
      );
    },
  };
};
export type BackendContractRepo = ReturnType<typeof createBackendContractRepo>;
