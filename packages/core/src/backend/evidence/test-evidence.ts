import {
  TestManifestSchema,
  type BackendTarget,
  type ProjectSnapshot,
  type TestManifest,
} from '@go-ship/schemas';
import type { BackendContractContent } from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import { emitterFor, type BackendAssets } from '../stacks';
import { fileRole } from './files';
import { TEST_MANIFEST_PATH } from './manifest';

/* Test helpers (C3-E): a pack, its manifest, the project snapshot and runs made from them. */

/** `assets` is the runtime content (tests pass `backendContent.runtime`; core never loads it). */
export function packOf(
  c: BackendContractContent,
  target: BackendTarget,
  assets: BackendAssets,
  revision = 1,
) {
  const files = emitterFor(target)!.files(c, revision, assets);
  const manifest: TestManifest = TestManifestSchema.parse(
    JSON.parse(files.find((f) => f.path === TEST_MANIFEST_PATH)!.content),
  );
  return { files, manifest };
}

export const snapshotOf = (files: BackendFile[]): ProjectSnapshot => ({
  files: files.map((f) => ({ path: f.path, content: f.content })),
  dependencies: {},
  skipped: 0,
  truncated: false,
});

/** One description per pgTAP assertion of the pack's test files (its last string literal). */
export function pgTapNames(files: BackendFile[]): string[] {
  return files
    .filter((f) => fileRole(f.path) === 'test')
    .flatMap((f) => f.content.split('\n'))
    .filter((l) =>
      /^select (is|isnt|ok|throws_ok|lives_ok|(has|hasnt|col)_\w+|results_eq)\(/.test(l),
    )
    .map((l) => [...l.matchAll(/'((?:[^']|'')*)'/g)].at(-1)?.[1]?.replace(/''/g, "'") ?? '')
    .filter(Boolean);
}

/** A TAP run (`ok n - name`) where `fail` names fail and `drop` names did not run. */
export function tapRun(names: string[], o: { fail?: RegExp; drop?: RegExp } = {}): string {
  return names
    .filter((n) => !o.drop?.test(n))
    .map((n, i) => `${o.fail?.test(n) ? 'not ok' : 'ok'} ${i + 1} - ${n}`)
    .join('\n');
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A JUnit report; `skip` names are skipped, `fail` names failed. */
export function junitRun(names: string[], o: { fail?: RegExp; skip?: RegExp } = {}): string {
  const cases = names.map((n) => {
    const body = o.fail?.test(n) ? '<failure message="x"/>' : o.skip?.test(n) ? '<skipped/>' : '';
    return `<testcase classname="tests/backend.test.ts" name="${esc(n)}">${body}</testcase>`;
  });
  return `<?xml version="1.0"?><testsuites><testsuite name="t">${cases.join('')}</testsuite></testsuites>`;
}
