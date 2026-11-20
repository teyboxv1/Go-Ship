import type {
  BackendContent,
  BackendContractContent,
  ToolProfile,
  ValidationFinding,
} from '@go-ship/schemas';
import { checkOpenApi } from '../api/openapi-check';
import { compileOpenApi } from '../api/openapi';
import type { BackendFile } from '../compile';
import { emitterFor } from '../stacks';
import { contractBlocked } from '../validate';
import { backendPhases, type BackendPhase } from './backend-phases';
import { contractDoc } from './contract-doc';
import { renderSkill } from './skills';

export interface BackendPack {
  phases: BackendPhase[];
  files: BackendFile[];
  /** Failed validation checks: no prompts are made until they are fixed (gate G1). */
  blocked: ValidationFinding[];
  /** Problems the OpenAPI check found (gate G2 for the compiler; should always be empty). */
  apiProblems: string[];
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
}): BackendPack {
  const { contract: c, content, tool, projectName, revision } = input;
  const blocked = contractBlocked(c);
  const doc: BackendFile = { path: DOC, content: contractDoc(c, content, projectName, revision) };
  const emitter = emitterFor(c.target);
  if (blocked.length || !emitter) return { phases: [], files: [doc], blocked, apiProblems: [] };

  const sql = emitter.files(c, revision, content.runtime);
  const api = compileOpenApi(c, projectName, revision);
  const files: BackendFile[] = [
    ...sql,
    doc,
    { path: OPENAPI, content: `${JSON.stringify(api, null, 2)}\n` },
    ...(content.skills[emitter.id as keyof typeof content.skills] ?? content.skills.supabase).map(
      (s) => renderSkill(s, DOC),
    ),
  ];
  const migration = sql.find((f) => f.path.includes('/migrations/'))?.path ?? '';
  const tests =
    sql.find(
      (f) =>
        (f.path.includes('/tests/') &&
          /\.(test\.)?(sql|ts)$/.test(f.path) &&
          /test/.test(f.path)) ||
        /^tests\/Feature\/\w+Test\.php$/.test(f.path),
    )?.path ?? '';
  const phases = backendPhases(
    c,
    content,
    tool,
    projectName,
    { migration, tests, doc: DOC, openapi: OPENAPI },
    emitter.testCount(c),
    (id, n) => emitter.phaseLines(c, id, n),
  );
  return { phases, files, blocked, apiProblems: checkOpenApi(api, c) };
}

export { selectControls, controlLine } from './controls';
export type { BackendPhase } from './backend-phases';
export { backendBundle, backendFolderName } from './bundle';
