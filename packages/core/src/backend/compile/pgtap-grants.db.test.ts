import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { compileBackendFiles, PGTAP_SHIM, POSTGRES_TEST_SHIM } from '.';

/*
 * The generated pgTAP suite of each confirmed-grant fixture (C2-C) on real Postgres (PGlite),
 * as CI runs it with the pgtap extension: the migration applies twice and every assertion passes.
 */

const TAP = /^(not )?ok\b|^# Looks like/;

describe('grant fixtures: generated pgTAP on real Postgres (PGlite)', () => {
  for (const fx of GRANT_FIXTURES)
    it(`${fx.name}: every pgTAP assertion passes`, async () => {
      const contract = withConfirmedGrants(fx, compileSample(fx.sample));
      const [migration, tests] = compileBackendFiles(contract);
      const db = await PGlite.create({ extensions: { btree_gist } });
      await db.exec(POSTGRES_TEST_SHIM);
      await db.exec(PGTAP_SHIM);
      await db.exec(migration!.content);
      await db.exec(migration!.content);
      const results = await db.exec(
        tests!.content.replace('create extension if not exists pgtap;', ''),
      );
      const lines = results
        .flatMap((r) => r.rows.flatMap((row) => Object.values(row)))
        .filter((v): v is string => typeof v === 'string' && TAP.test(v));
      expect(lines.filter((l) => !l.startsWith('ok'))).toEqual([]);
      expect(lines.length).toBeGreaterThan(5);
      await db.close();
    }, 60_000);
});
