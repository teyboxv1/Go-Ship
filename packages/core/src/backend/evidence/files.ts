import type { ManifestFile } from '@go-ship/schemas';

/*
 * C3-E: which generated files the test manifest pins by hash. Tests and migrations are never
 * edited by the user (new changes go into new migration files), and the server stacks' tests
 * and enforcement read contract.json. Rule files, runtime code and docs are not pinned: the
 * coding tool works in those.
 */

const ROLES: [RegExp, ManifestFile['role']][] = [
  [/^supabase\/tests\/[^/]+\.sql$/, 'test'],
  [/^tests\/.+\.(ts|php)$/, 'test'],
  // C3-F: the own-server database-rule cases the generated runner executes.
  [/^tests\/goship-db-rules\.json$/, 'test'],
  // Go Ship's own migrations only (`…_goship_r3.sql`), not the app's other migrations.
  [/^supabase\/migrations\/[^/]*goship[^/]*\.sql$/, 'migration'],
  [/^server\/db\/migrations\/[^/]*goship[^/]*\.sql$/, 'migration'],
  [/^database\/migrations\/(sql\/)?[^/]*goship[^/]*\.(php|sql)$/, 'migration'],
  [/^(server|app\/GoShip)\/contract\.json$/, 'contract'],
];

export function fileRole(path: string): ManifestFile['role'] | null {
  return ROLES.find(([re]) => re.test(path))?.[1] ?? null;
}
