import { describe, expect, it } from 'vitest';
import { freshDb, testEngine } from './compile/test-db';

/*
 * Which engine the C0 database tests ran on. CI's `postgres` job sets GO_SHIP_REQUIRE_PG=16 with
 * TEST_DATABASE_URL: this test then fails unless every database test really ran on Postgres 16.
 */
describe('database test engine', () => {
  it('runs on the engine CI asks for', async () => {
    const required = process.env.GO_SHIP_REQUIRE_PG;
    const db = await freshDb();
    const v = (await db.query<{ v: string }>("select current_setting('server_version_num') as v"))
      .rows[0]!.v;
    await db.close();
    console.log(`database tests engine: ${testEngine()} (server_version_num ${v})`);
    if (required) {
      expect(testEngine()).toBe('postgres');
      expect(v.startsWith(required)).toBe(true);
    } else expect(Number(v)).toBeGreaterThan(0);
  }, 60_000);
});
