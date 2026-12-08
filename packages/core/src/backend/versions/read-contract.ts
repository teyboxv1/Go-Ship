import {
  BackendContractContentSchema,
  BackendContractSchema,
  BackendContractV1ContentSchema,
  BackendContractV1Schema,
  BackendContractV2ContentSchema,
  BackendContractV2Schema,
  type BackendContract,
  type BackendContractContent,
} from '@go-ship/schemas';
import { upgradeV1ToV2 } from './v1-to-v2';
import { upgradeV2ToV3 } from './v2-to-v3';

/*
 * The composed reader (fix plan C1): every stored version keeps its own schema; reading parses a
 * row with the schema of its `version` and runs the upgraders in order (v1 → v2 → v3; v3 → v4 in
 * C3). Stored rows are never rewritten.
 */

const versionOf = (raw: unknown): unknown =>
  typeof raw === 'object' && raw !== null ? (raw as { version?: unknown }).version : undefined;

/** Contract content of any stored version, as the current version. */
export function readContractContent(raw: unknown): BackendContractContent {
  const v = versionOf(raw);
  if (v === 3) return BackendContractContentSchema.parse(raw);
  if (v === 2) return upgradeV2ToV3(BackendContractV2ContentSchema.parse(raw));
  if (v === 1) return upgradeV2ToV3(upgradeV1ToV2(BackendContractV1ContentSchema.parse(raw)));
  throw new Error(`Unknown Backend Contract version: ${String(v)}`);
}

/** A stored contract row (content + project, revision, basis) of any version, as the current version. */
export function readStoredContract(raw: unknown): BackendContract {
  const v = versionOf(raw);
  if (v === 3) return BackendContractSchema.parse(raw);
  if (v === 2) {
    const row = BackendContractV2Schema.parse(raw);
    const { projectId, revision, basis, createdAt } = row;
    return { ...upgradeV2ToV3(row), projectId, revision, basis, createdAt };
  }
  if (v !== 1) throw new Error(`Unknown Backend Contract version: ${String(v)}`);
  const row = BackendContractV1Schema.parse(raw);
  const { projectId, revision, basis, createdAt } = row;
  return { ...upgradeV2ToV3(upgradeV1ToV2(row)), projectId, revision, basis, createdAt };
}
