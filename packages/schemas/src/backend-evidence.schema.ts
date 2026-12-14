import { z } from 'zod';
import { SecurityStackSchema } from './backend-security.schema';

/*
 * C3-E: the test manifest shipped with every pack (goship/test-manifest.json) and the application
 * evidence Build Check derives from it. Evidence about a user's app is `reported` at most: the
 * user's own run, matched by test names, counts, contract revision and file hashes. Go Ship never
 * labels a user's application verified, secure or production-ready.
 */

/** A file Go Ship generated and the user must not edit; sha256 of its LF-normalized text. */
export const ManifestFileSchema = z.object({
  path: z.string(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  role: z.enum(['test', 'migration', 'contract']),
});
export type ManifestFile = z.infer<typeof ManifestFileSchema>;

/**
 * What Go Ship produced for one critical rule on one stack:
 * bound = its artifact ships (a `goship:INV-n` marker or a contract.json rule key) and ≥1 generated
 * test carries `[INV-n]`; unbound = the artifact ships but no test on this stack decides it;
 * held = not compiled, and the operations it governs are held; unsupported = not compiled.
 * agent (V1) = the app's own code must enforce it: its operation ships refusing (or, for a side
 * effect, running) until the coding agent builds it; its tests are the agent's `[INV-n]` tests.
 */
export const RuleGenerationSchema = z.enum(['bound', 'unbound', 'held', 'unsupported', 'agent']);
export type RuleGeneration = z.infer<typeof RuleGenerationSchema>;

export const ManifestRuleSchema = z.object({
  id: z.string(),
  statement: z.string(),
  generation: RuleGenerationSchema,
  reason: z.string(),
  /** The tag every bound test name carries (`[INV-n]`). */
  tag: z.string(),
  /**
   * Exact test names (identities), when the suite fixes them at generation time: pgTAP and the
   * own-server database-rule suite (C3-F). Unique within a manifest rule.
   */
  names: z.array(z.string()),
  /** Distinct passing tests carrying the tag a complete run reports beyond `names` (API cases). */
  min: z.number().int().min(0),
});
export type ManifestRule = z.infer<typeof ManifestRuleSchema>;

export const TestManifestSchema = z.object({
  kind: z.literal('goship-test-manifest'),
  version: z.literal(1),
  stack: SecurityStackSchema,
  revision: z.number().int().min(1),
  compiler: z.string(),
  /** Every run of this pack's suite reports a test named with this tag (`[goship r3]`). */
  revisionTag: z.string(),
  /** The fewest passing tests a complete run reports (pgTAP: the plans of every suite, summed). */
  tests: z.number().int().min(0),
  files: z.array(ManifestFileSchema),
  rules: z.array(ManifestRuleSchema),
  /** The security-case manifest of the same pack (C2-D), kept as its own file. */
  security: z.object({ path: z.string(), cases: z.number().int().min(0) }),
});
export type TestManifest = z.infer<typeof TestManifestSchema>;

/**
 * Where the evidence came from. Only `pasted` (the local project folder plus the output the user
 * pasted) is read today; `repository` is the shape a future GitHub integration fills (a commit and
 * its CI report), and is refused until that exists.
 */
export const EvidenceSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('pasted') }),
  z.object({
    kind: z.literal('repository'),
    provider: z.literal('github'),
    repository: z.string(),
    commit: z.string(),
    report: z.string().optional(),
  }),
]);
export type EvidenceSource = z.infer<typeof EvidenceSourceSchema>;

/** reported = the user's run of the bound tests passed (never "verified"); the rest say why not. */
export const RuleEvidenceStateSchema = z.enum([
  'reported',
  'failed',
  'not_verified',
  'unsupported',
  'held',
]);
export type RuleEvidenceState = z.infer<typeof RuleEvidenceStateSchema>;

export const FileBindingSchema = z.object({
  path: z.string(),
  state: z.enum(['match', 'edited', 'missing', 'unread']),
});

export const ApplicationEvidenceSchema = z.object({
  source: EvidenceSourceSchema,
  stack: SecurityStackSchema,
  revision: z.number().int().min(1),
  binding: z.object({
    /** The revision tag found in the output: match, another revision, or none. */
    revision: z.enum(['match', 'mismatch', 'missing']),
    outputRevision: z.number().int().nullable(),
    files: z.array(FileBindingSchema),
  }),
  output: z.object({
    /** names = per-test results (JUnit, TAP lines); summary = counts only; none = nothing pasted. */
    level: z.enum(['names', 'summary', 'none']),
    expected: z.number().int().min(0),
    passed: z.number().int().min(0),
    failed: z.number().int().min(0),
    skipped: z.number().int().min(0),
  }),
  rules: z.array(
    z.object({
      id: z.string(),
      statement: z.string(),
      state: RuleEvidenceStateSchema,
      detail: z.string(),
    }),
  ),
  readiness: z.object({
    state: z.enum(['not_assessed', 'blocked', 'checks_reported']),
    label: z.string(),
    open: z.array(z.string()),
  }),
});
export type ApplicationEvidence = z.infer<typeof ApplicationEvidenceSchema>;
