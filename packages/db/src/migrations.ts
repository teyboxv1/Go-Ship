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
];
