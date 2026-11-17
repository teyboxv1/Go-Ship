import type {
  BackendContent,
  BackendContractContent,
  ToolProfile,
  ValidationFinding,
} from '@go-ship/schemas';
import { checkOpenApi } from '../api/openapi-check';
import { compileOpenApi } from '../api/openapi';
import { compileBackendFiles, type BackendFile } from '../compile';
import { compilePgTap } from '../compile/pgtap';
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
  if (blocked.length || c.target === 'none')
    return { phases: [], files: [doc], blocked, apiProblems: [] };

  const sql = compileBackendFiles(c, revision);
  const api = compileOpenApi(c, projectName, revision);
  const files: BackendFile[] = [
    ...sql,
    doc,
    ...(c.target === 'supabase' || c.target === 'typescript' || c.target === 'laravel'
      ? [{ path: OPENAPI, content: `${JSON.stringify(api, null, 2)}\n` }]
      : []),
    ...content.skills.map((s) => renderSkill(s, DOC)),
  ];
  const migration = sql.find((f) => f.path.includes('/migrations/'))?.path ?? '';
  const tests = sql.find((f) => f.path.includes('/tests/'))?.path ?? '';
  const phases = backendPhases(
    c,
    content,
    tool,
    projectName,
    { migration, tests, doc: DOC, openapi: OPENAPI },
    c.target === 'supabase' ? compilePgTap(c).assertions : 0,
  );
  return { phases, files, blocked, apiProblems: checkOpenApi(api, c) };
}

export { selectControls, controlLine } from './controls';
export type { BackendPhase } from './backend-phases';
export { backendBundle, backendFolderName } from './bundle';
