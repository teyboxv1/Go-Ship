import { REQUIREMENTS, requirementsDoc, requirementsSection } from './requirements';
import type {
  BackendContent,
  BackendContractContent,
  Language,
  SpecRule,
  ToolProfile,
  ValidationFinding,
} from '@go-ship/schemas';
import { checkOpenApi } from '../api/openapi-check';
import { compileOpenApi } from '../api/openapi';
import type { BackendFile } from '../compile';
import { emitterFor } from '../stacks';
import { migrationFindings, stackHistory } from '../stacks/migration';
import { contractBlocked, operationBlocks, withoutHeld } from '../validate';
import { backendPhases, type BackendPhase } from './backend-phases';
import { contractDoc } from './contract-doc';
import { heldSection } from './held';
import { rolesSection } from './roles';
import { securityUpdateOfPack, securitySection, type PackSecurityUpdate } from './security';
import { renderSkill } from './skills';
import { stackInfo, type StackInfo } from './stack-info';

export interface BackendPack {
  /** The chosen stack, why, and what a technical user may switch to. */
  stack: StackInfo;
  phases: BackendPhase[];
  files: BackendFile[];
  /** Failed validation checks: no prompts are made until they are fixed (gate G1). */
  blocked: ValidationFinding[];
  /** Held operations (C0): left out of every file and phase, each with its explanation. */
  held: ValidationFinding[];
  /** Problems the OpenAPI check found (gate G2 for the compiler; should always be empty). */
  apiProblems: string[];
  /**
   * Set when earlier revisions had access this one does not: an app built from them keeps that
   * access until the user applies the update (files + steps in the first phase).
   */
  securityUpdate: PackSecurityUpdate | null;
}

const DOC = 'docs/backend-contract.md';
const OPENAPI = 'docs/openapi.json';

/**
 * Everything Go Ship ships for the backend: the migration and pgTAP tests, the contract document,
 * the OpenAPI contract, the backend agent skills and the paste-ready backend phases.
 */
export function buildBackendPack(input: {
  contract: BackendContractContent;
  content: BackendContent;
  tool: ToolProfile;
  projectName: string;
  revision: number;
  /** Language of the stack label (reasons are already in the project's language). */
  language?: Language;
  /** The user reads technical detail (Tech Grill level): they may change the stack. */
  technical?: boolean;
  /**
   * Earlier recorded revisions of this backend: the ordered migration deltas start from them
   * (C1 checkpoint C), and the removal of access they named is part of each delta.
   */
  previous?: Array<BackendContractContent & { revision?: number }>;
  /** V1 (C5): the confirmed spec's rules, handed to the agent as `goship/REQUIREMENTS.md`. */
  specRules?: SpecRule[];
}): BackendPack {
  const { contract: c, content, tool, projectName, revision } = input;
  const stack = stackInfo(c, content.stackRules, input.language ?? 'en', tool, input.technical);
  const history = stackHistory(c, input.previous ?? []);
  // A change Go Ship cannot migrate from the latest deployed-able revision blocks the pack.
  const blocked = [...contractBlocked(c), ...migrationFindings(c, revision, history)];
  const held = operationBlocks(c);
  const doc: BackendFile = { path: DOC, content: contractDoc(c, content, projectName, revision) };
  const emitter = emitterFor(c.target);
  if (blocked.length || !emitter)
    return {
      stack,
      phases: [],
      files: [doc],
      blocked,
      held,
      apiProblems: [],
      securityUpdate: null,
    };

  const built = withoutHeld(c);
  // The emitter leaves held operations out of this revision and of every earlier one.
  const sql = emitter.files(c, revision, content.runtime, { history, held: [] });
  const security = securityUpdateOfPack(
    c,
    input.previous ?? [],
    sql.map((f) => f.path).filter((p) => /^goship\/(preflight|adopt)\/|_goship_r\d+\.sql$/.test(p)),
  );
  const api = compileOpenApi(built, projectName, revision);
  const rules = input.specRules ?? [];
  const files: BackendFile[] = [
    ...sql,
    doc,
    ...(rules.length ? [{ path: REQUIREMENTS, content: requirementsDoc(c, rules) }] : []),
    { path: OPENAPI, content: `${JSON.stringify(api, null, 2)}\n` },
    ...(content.skills[emitter.id as keyof typeof content.skills] ?? content.skills.supabase).map(
      (s) => renderSkill(s, DOC),
    ),
  ];
  const migrations = sql.filter((f) => f.path.includes('/migrations/'));
  const migration =
    (migrations.find((f) => /_baseline\./.test(f.path)) ?? migrations[0])?.path ?? '';
  const tests =
    sql.find(
      (f) =>
        (f.path.includes('/tests/') &&
          /\.(test\.)?(sql|ts)$/.test(f.path) &&
          /test/.test(f.path)) ||
        /^tests\/Feature\/\w+Test\.php$/.test(f.path),
    )?.path ?? '';
  const phases = backendPhases(
    built,
    content,
    tool,
    projectName,
    { migration, tests, doc: DOC, openapi: OPENAPI },
    emitter.testCount(built),
    (id, n) => emitter.phaseLines(built, id, n),
    [
      ...securitySection(security, c.target, emitter.testCommand),
      ...heldSection(c),
      ...requirementsSection(rules),
      ...rolesSection(c),
    ],
  );
  return {
    stack,
    phases,
    files,
    blocked,
    held,
    apiProblems: checkOpenApi(api, built),
    securityUpdate: security,
  };
}

export { selectControls, controlLine } from './controls';
export type { BackendPhase } from './backend-phases';
export type { PackSecurityUpdate } from './security';
export { backendBundle, backendFolderName } from './bundle';
export { STACK_CHOICE, stackInfo, stackLabel } from './stack-info';
export type { StackInfo, StackOption } from './stack-info';
