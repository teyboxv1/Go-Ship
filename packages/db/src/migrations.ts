/** Ordered, append-only migrations. Never edit a shipped entry — add a new one. */
export const MIGRATIONS: string[] = [
  `CREATE TABLE projects (
     id TEXT PRIMARY KEY,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     status TEXT NOT NULL,
     input_json TEXT NOT NULL,
     raw_idea_text TEXT NOT NULL,
     target_tool TEXT
   );
   CREATE TABLE blueprints (
     project_id TEXT NOT NULL REFERENCES projects(id),
     version INTEGER NOT NULL,
     json TEXT NOT NULL,
     created_at TEXT NOT NULL,
     PRIMARY KEY (project_id, version)
   );
   CREATE TABLE answers (
     id TEXT PRIMARY KEY,
     project_id TEXT NOT NULL REFERENCES projects(id),
     question_id TEXT NOT NULL,
     section TEXT NOT NULL,
     question_text TEXT NOT NULL,
     value TEXT NOT NULL,
     skipped INTEGER NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE TABLE prompts (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     project_id TEXT NOT NULL REFERENCES projects(id),
     json TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE TABLE events (
     id TEXT PRIMARY KEY,
     project_id TEXT,
     stage TEXT NOT NULL,
     action TEXT NOT NULL,
     input_json TEXT,
     output_json TEXT,
     ok INTEGER NOT NULL,
     model TEXT,
     duration_ms INTEGER NOT NULL,
     created_at TEXT NOT NULL
   );`,
  // 2 — Grill Up question kinds (bank | confirm | challenge | followup). Non-bank answers store section ''.
  `ALTER TABLE answers ADD COLUMN kind TEXT NOT NULL DEFAULT 'bank';`,
  // 3 — Module 01: users/sessions, chat messages, URL references, attachments, AI grill questions.
  `CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_at TEXT NOT NULL);
   CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL);
   ALTER TABLE projects ADD COLUMN owner_id TEXT;
   ALTER TABLE projects ADD COLUMN language TEXT NOT NULL DEFAULT 'en';
   ALTER TABLE projects ADD COLUMN type_source TEXT NOT NULL DEFAULT 'default';
   CREATE TABLE messages (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), role TEXT NOT NULL,
     text TEXT NOT NULL, original_text TEXT, attachment_ids TEXT NOT NULL DEFAULT '[]', urls TEXT NOT NULL DEFAULT '[]',
     based_on_message_id TEXT, suggested_type TEXT, created_at TEXT NOT NULL, edited_at TEXT
   );
   CREATE TABLE url_references (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), message_id TEXT NOT NULL,
     url TEXT NOT NULL, status TEXT NOT NULL, title TEXT, excerpt TEXT, content TEXT, error TEXT, created_at TEXT NOT NULL
   );
   CREATE TABLE attachments (
     id TEXT PRIMARY KEY, project_id TEXT REFERENCES projects(id), owner_id TEXT, message_id TEXT,
     name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, path TEXT NOT NULL,
     status TEXT NOT NULL, error TEXT, extracted_text TEXT, created_at TEXT NOT NULL, removed_at TEXT
   );
   CREATE TABLE grill_questions (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), round INTEGER NOT NULL,
     json TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
   );`,
  // 4 — Grill Up v1.1: the critical topic an answer covered ('' = none).
  `ALTER TABLE answers ADD COLUMN topic TEXT NOT NULL DEFAULT '';`,
  // 5 — Question ids are unique per project, not globally (bank question ids repeat across projects).
  `CREATE TABLE grill_questions_v2 (
     id TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id), round INTEGER NOT NULL,
     json TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL,
     PRIMARY KEY (project_id, id)
   );
   INSERT INTO grill_questions_v2 SELECT id, project_id, round, json, status, created_at FROM grill_questions;
   DROP TABLE grill_questions;
   ALTER TABLE grill_questions_v2 RENAME TO grill_questions;`,
  // 6 — Module 03 Tech Grill: the Technical Blueprint per project.
  `CREATE TABLE tech_states (
     project_id TEXT PRIMARY KEY REFERENCES projects(id), json TEXT NOT NULL, updated_at TEXT NOT NULL
   );`,
  // 7 — Iteration loop: follow-up prompts after the first build.
  `CREATE TABLE follow_ups (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), json TEXT NOT NULL, created_at TEXT NOT NULL
   );`,
  // 8 — Design Direction: the chosen design system (palette, fonts, style) per project.
  `CREATE TABLE designs (
     project_id TEXT PRIMARY KEY REFERENCES projects(id), json TEXT NOT NULL, updated_at TEXT NOT NULL
   );`,
  // 9 — Build-check loop: results of checking the user's code after each phase.
  `CREATE TABLE build_checks (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), phase INTEGER NOT NULL,
     passed INTEGER NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL
   );`,
  // 10 — Step B build spec (data model, roles, screens, rules), cached per Blueprint + decisions.
  `CREATE TABLE build_specs (
     project_id TEXT PRIMARY KEY REFERENCES projects(id), basis TEXT NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL
   );`,
  // 11 — Build phases the user ticked as done on the prompt screen.
  `CREATE TABLE phase_marks (
     project_id TEXT NOT NULL REFERENCES projects(id), phase INTEGER NOT NULL, done_at TEXT NOT NULL,
     PRIMARY KEY (project_id, phase)
   );`,
  // 12 — Phase 2 Backend Contract: every revision kept, so changes can be diffed (schema evolution).
  `CREATE TABLE backend_contracts (
     project_id TEXT NOT NULL REFERENCES projects(id), revision INTEGER NOT NULL, basis TEXT NOT NULL,
     json TEXT NOT NULL, created_at TEXT NOT NULL,
     PRIMARY KEY (project_id, revision)
   );`,
  // 13 — Phase 2 Build Check for backend phases (statuses + imported test results).
  `CREATE TABLE backend_checks (
     id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), phase INTEGER NOT NULL,
     passed INTEGER NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL
   );`,
  // 14 — C1: the draft each contract revision was compiled from, its AI basis, and the version of
  // its JSON. Nullable/defaulted only: rows stored before stay as they are (read as v1, no draft).
  `ALTER TABLE backend_contracts ADD COLUMN draft TEXT;
   ALTER TABLE backend_contracts ADD COLUMN ai_basis TEXT;
   ALTER TABLE backend_contracts ADD COLUMN contract_version INTEGER NOT NULL DEFAULT 1;`,
];
