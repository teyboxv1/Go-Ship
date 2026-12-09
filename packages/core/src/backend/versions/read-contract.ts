import {
  BackendContractContentSchema,
  BackendContractSchema,
  BackendContractV1ContentSchema,
  BackendContractV1Schema,
  BackendContractV2ContentSchema,
  BackendContractV2Schema,
  BackendContractV3ContentSchema,
  BackendContractV3Schema,
  type BackendContract,
  type BackendContractContent,
  type BackendContractV3Content,
} from '@go-ship/schemas';
import { upgradeV1ToV2 } from './v1-to-v2';
import { upgradeV2ToV3 } from './v2-to-v3';
import { upgradeV3ToV4 } from './v3-to-v4';

/*
 * The composed reader (fix plan C1): every stored version keeps its own schema; reading parses a
 * row with the schema of its `version` and runs the upgraders in order (v1 → v2 → v3 → v4).
 * Stored rows are never rewritten.
 */

const versionOf = (raw: unknown): unknown =>
  typeof raw === 'object' && raw !== null ? (raw as { version?: unknown }).version : undefined;

/** Content of a stored v1–v3 row as v3 (the step before typing). */
function asV3(raw: unknown, v: unknown): BackendContractV3Content {
  if (v === 3) return BackendContractV3ContentSchema.parse(raw);
  if (v === 2) return upgradeV2ToV3(BackendContractV2ContentSchema.parse(raw));
  if (v === 1) return upgradeV2ToV3(upgradeV1ToV2(BackendContractV1ContentSchema.parse(raw)));
  throw new Error(`Unknown Backend Contract version: ${String(v)}`);
}

/** Contract content of any stored version, as the current version. */
export function readContractContent(raw: unknown): BackendContractContent {
  const v = versionOf(raw);
  if (v === 4) return BackendContractContentSchema.parse(raw);
  return upgradeV3ToV4(asV3(raw, v));
}

const ROW_SCHEMAS = {
  1: BackendContractV1Schema,
  2: BackendContractV2Schema,
  3: BackendContractV3Schema,
};

/** A stored contract row (content + project, revision, basis) of any version, as the current version. */
export function readStoredContract(raw: unknown): BackendContract {
  const v = versionOf(raw);
  if (v === 4) return BackendContractSchema.parse(raw);
  const schema = v === 1 || v === 2 || v === 3 ? ROW_SCHEMAS[v] : null;
  if (!schema) throw new Error(`Unknown Backend Contract version: ${String(v)}`);
  const { projectId, revision, basis, createdAt } = schema.parse(raw);
  return { ...readContractContent(raw), projectId, revision, basis, createdAt };
}
