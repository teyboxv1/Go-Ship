import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../connection';
import { MIGRATIONS } from '../migrations';
import { BackendContractSchema, BackendContractV1Schema } from '@go-ship/schemas';
import { createBackendContractRepo, type ReadStoredContract } from './backend-contract.repo';

/* C1 checkpoint A: migration 14 on a database that already has contracts, and the draft columns. */

const FIXTURE = join(__dirname, '../../../core/src/backend/__fixtures__/b5.4/barber.contract.json');
/** A real stored b5.4 contract as a row of project p1. */
const contractJson = (revision: number) => ({
  ...(JSON.parse(readFileSync(FIXTURE, 'utf8')) as object),
  projectId: 'p1',
  revision,
  basis: `basis-${revision}`,
  createdAt: '2026-12-01T00:00:00.000Z',
});

/**
 * The repo reads rows through an injected reader (core's upgrader in the app). Here: a stub that
 * records each version it was given and parses v1 rows with the v1 schema.
 */
function reader() {
  const seen: unknown[] = [];
  const read: ReadStoredContract = (raw) => {
    const v = (raw as { version?: unknown }).version;
    seen.push(v);
    if (v === 1) BackendContractV1Schema.parse(raw);
    return (v === 2 ? BackendContractSchema.parse(raw) : raw) as never;
  };
  return { read, seen };
}

/** A database file at migration 13 (before C1) with one stored contract. */
function before14(path: string) {
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE _migrations (version INTEGER PRIMARY KEY)');
  MIGRATIONS.slice(0, 13).forEach((sql, i) => {
    db.exec(sql);
    db.prepare('INSERT INTO _migrations (version) VALUES (?)').run(i + 1);
  });
  db.prepare(
    "INSERT INTO projects (id, created_at, updated_at, status, input_json, raw_idea_text) VALUES ('p1', 'x', 'x', 'draft', '{}', 'idea')",
  ).run();
  db.prepare(
    'INSERT INTO backend_contracts (project_id, revision, basis, json, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run('p1', 1, 'basis-1', JSON.stringify(contractJson(1)), 'x');
  db.close();
}

describe('backend_contracts after migration 14', () => {
  it('keeps rows stored before C1 as they were: v1, no draft, no AI basis', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'goship-m14-')), 'go-ship.db');
    before14(path);
    const db = openDatabase(path);
    const cols = db.prepare('PRAGMA table_info(backend_contracts)').all() as { name: string }[];
    expect(cols.map((c) => c.name)).toEqual(
      expect.arrayContaining(['draft', 'ai_basis', 'contract_version']),
    );
    const raw = db.prepare('SELECT json, contract_version FROM backend_contracts').get() as {
      json: string;
      contract_version: number;
    };
    expect(raw.contract_version).toBe(1);
    expect(JSON.parse(raw.json)).toEqual(contractJson(1)); // never rewritten
    const { read, seen } = reader();
    const repo = createBackendContractRepo(db, read);
    expect(repo.latestWithDraft('p1')).toMatchObject({ draft: null, aiBasis: null });
    expect(seen).toEqual([1]); // the stored v1 JSON goes to the reader as it is
    db.close();
  });

  it('stores a draft and AI basis beside a new revision', () => {
    const db = openDatabase(':memory:');
    db.prepare(
      "INSERT INTO projects (id, created_at, updated_at, status, input_json, raw_idea_text) VALUES ('p1', 'x', 'x', 'draft', '{}', 'idea')",
    ).run();
    const repo = createBackendContractRepo(db, reader().read);
    const draft = { kind: 'empty' as const, revision: 2, reason: 'No backend needed.' };
    repo.insert(contractJson(1) as never);
    repo.insert(contractJson(2) as never, { draft, aiBasis: 'ai-1' });
    expect(repo.latestWithDraft('p1')).toMatchObject({
      contract: { revision: 2 },
      draft,
      aiBasis: 'ai-1',
    });
    expect(repo.latest('p1')!.revision).toBe(2);
    db.close();
  });
});
