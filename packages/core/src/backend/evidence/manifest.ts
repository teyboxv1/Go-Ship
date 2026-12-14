import type {
  BackendContractContent,
  SecurityManifest,
  SecurityStack,
  TestManifest,
} from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import { ruleBindings } from './bindings';
import { fileRole } from './files';
import { normalizedSha256 } from './sha256';

/*
 * C3-E (plan §5): goship/test-manifest.json, one per pack. It binds the pack's tests to this
 * contract revision: the revision tag every run reports, the sha256 of every generated test,
 * migration and contract.json, the expected test count, each critical rule's bound tests, and the
 * security-case manifest (which stays its own file). Build Check recomputes it from the stored
 * contract; the copy in the project is for the user and for tools that read the repository.
 */

export const TEST_MANIFEST_PATH = 'goship/test-manifest.json';

/** The tag a suite of this revision reports (a test name), so output is bound to its revision. */
export const revisionTag = (revision: number) => `[goship r${revision}]`;

/** The revision a test name reports, if any. */
export function reportedRevision(name: string): number | null {
  const m = /\[goship r(\d+)\]/.exec(name);
  return m ? Number(m[1]) : null;
}

export interface ManifestInput {
  contract: BackendContractContent;
  stack: SecurityStack;
  revision: number;
  compiler: string;
  /** The pack's files for this stack (everything but the manifest itself). */
  files: BackendFile[];
  tests: number;
  security: { path: string; manifest: SecurityManifest };
}

/** pgTAP files state their plan (`select plan(N)`): every suite of the pack, summed. */
function plannedTests(files: BackendFile[]): number | null {
  const plans = files
    .filter((f) => fileRole(f.path) === 'test')
    .flatMap((f) => [...f.content.matchAll(/^select plan\((\d+)\);$/gm)].map((m) => Number(m[1])));
  return plans.length ? plans.reduce((a, b) => a + b, 0) : null;
}

export function testManifest(i: ManifestInput): TestManifest {
  return {
    kind: 'goship-test-manifest',
    version: 1,
    stack: i.stack,
    revision: i.revision,
    compiler: i.compiler,
    revisionTag: revisionTag(i.revision),
    tests: plannedTests(i.files) ?? i.tests,
    files: i.files.flatMap((f) => {
      const role = fileRole(f.path);
      return role ? [{ path: f.path, sha256: normalizedSha256(f.content), role }] : [];
    }),
    rules: ruleBindings(i.contract, i.stack, i.files),
    security: { path: i.security.path, cases: i.security.manifest.cases.length },
  };
}
