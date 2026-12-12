import type { BackendContractContent, Policy } from '@go-ship/schemas';

/*
 * TEST ONLY (C3-C2 plan §3.5, §8.3). Go Ship never ships what this builds.
 *
 * Held operations are not generated, so the rules that guard them (review INV-2, INV-5) could not
 * be run on any stack. This builds a contract in which the named operations are no longer held,
 * with the permissions a test states explicitly (each marked with the grant `TEST-ONLY`), so the
 * ordinary compilers generate them and their generated tests can run.
 *
 * Only test files and the CI sample scripts may import this module: an import-boundary test
 * fails if anything else does (services, web, MCP server, the stack emitters, the compiler).
 */

export const TEST_ONLY_GRANT = 'TEST-ONLY';

export interface TestRelease {
  /** The held operations to generate anyway. */
  operations: string[];
  /** The permissions the test grants for them (never inferred). */
  policies: Policy[];
}

export function testOnlyRelease(c: BackendContractContent, r: TestRelease): BackendContractContent {
  const missing = r.operations.filter((id) => !c.operations.some((o) => o.id === id));
  if (missing.length) throw new Error(`test-only release: no operation ${missing.join(', ')}`);
  return {
    ...c,
    validation: c.validation.filter(
      (f) => !(f.status === 'failed' && r.operations.includes(f.subject)),
    ),
    policies: [...c.policies, ...r.policies.map((p) => ({ ...p, grant: TEST_ONLY_GRANT }))],
  };
}
