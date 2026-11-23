import type {
  BackendCheckItem,
  BackendContractContent,
  BackendPhaseId,
  BackendTarget,
} from '@go-ship/schemas';
import type { AdapterEntry } from '../api/adapter-map';
import type { ProbeInput } from '../check/probes';
import type { BackendFile } from '../compile';

/** Packed runtime templates per stack (content/backend/runtime/<stack>.json). */
export interface BackendAssets {
  typescript?: BackendFile[];
  laravel?: BackendFile[];
}

/**
 * One backend stack (ADR 003). The Backend Contract is the same for every stack; an emitter turns
 * it into that stack's files, frontend calls, phase facts, Build Check probes and tests.
 */
export interface StackEmitter {
  id: Exclude<BackendTarget, 'builtin'>;
  /** Generated files (migration, access, operations, tests). */
  files(c: BackendContractContent, revision: number, assets?: BackendAssets): BackendFile[];
  /** The real call that replaces each mock frontend service function. */
  adapters(c: BackendContractContent): AdapterEntry[];
  /** Project facts for one backend phase, as Markdown list lines. */
  phaseLines(c: BackendContractContent, phase: BackendPhaseId, testCount: number): string[];
  /** Build Check probes, including the imported test results. */
  probes(i: ProbeInput): BackendCheckItem[];
  /** How many test assertions Go Ship generated (fewer passing = tests were removed). */
  testCount(c: BackendContractContent): number;
  /** The command the user runs; its output is pasted into Build Check. */
  testCommand: string;
}
