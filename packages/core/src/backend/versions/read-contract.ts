import {
  BackendContractContentSchema,
  BackendContractSchema,
  BackendContractV2ContentSchema,
  BackendContractV2Schema,
  type BackendContractV2,
  type BackendContractV2Content,
} from '@go-ship/schemas';
import { upgradeV1ToV2 } from './v1-to-v2';

/*
 * The composed reader (fix plan C1): every stored version keeps its own schema; reading parses a
 * row with the schema of its `version` and runs the upgraders in order (v1 → v2 now; v2 → v3 in C2,
 * v3 → v4 in C3). Stored rows are never rewritten.
 */

const versionOf = (raw: unknown): unknown =>
  typeof raw === 'object' && raw !== null ? (raw as { version?: unknown }).version : undefined;

/** Contract content of any stored version, as the current version. */
export function readContractContent(raw: unknown): BackendContractV2Content {
  const v = versionOf(raw);
  if (v === 2) return BackendContractV2ContentSchema.parse(raw);
  if (v === 1) return upgradeV1ToV2(BackendContractContentSchema.parse(raw));
  throw new Error(`Unknown Backend Contract version: ${String(v)}`);
}

/** A stored contract row (content + project, revision, basis) of any version, as the current version. */
export function readStoredContract(raw: unknown): BackendContractV2 {
  const v = versionOf(raw);
  if (v === 2) return BackendContractV2Schema.parse(raw);
  if (v !== 1) throw new Error(`Unknown Backend Contract version: ${String(v)}`);
  const row = BackendContractSchema.parse(raw);
  const { projectId, revision, basis, createdAt } = row;
  return { ...upgradeV1ToV2(row), projectId, revision, basis, createdAt };
}
