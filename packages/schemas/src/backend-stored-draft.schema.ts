import { z } from 'zod';
import {
  ContractEntityV1Schema,
  InvariantV1Schema,
  OperationV1Schema,
  QueryPatternSchema,
  StateMachineSchema,
} from './backend-contract.schema';
import {
  ContractEntitySchema,
  InvariantV2Schema,
  OperationSchema,
} from './backend-contract-v2.schema';
import { ContractDraftAiOutputSchema } from './backend-draft.schema';

/*
 * The draft a contract revision was compiled from, stored beside it (fix plan C1). Its `kind` is
 * the provenance: what the AI wrote, what Go Ship rebuilt from a contract stored before drafts
 * were kept, or nothing (no backend needed). A reconstruction is never labelled as an AI draft.
 */

/** What a contract stored before C1 cannot give back (its AI draft was never kept). */
export const LostDraftPartSchema = z.enum([
  /** The AI's wording and ordering, and any item the compiler discarded. */
  'ai-wording-and-discarded-items',
  /** The raw rule text of invariants mapped to a rule id (only the id is kept). */
  'invariant-rule-text',
  /** Ownership lines, unique keys, checks or locations that did not resolve before C0. */
  'unresolved-lines',
  /** The original wording of resolved ownership, uniques and checks (kept as compiled). */
  'original-wording',
]);
export type LostDraftPart = z.infer<typeof LostDraftPartSchema>;

/** The deterministic parts of a stored contract, as compiled: everything recompiling needs. */
const parts = <E extends z.ZodTypeAny, O extends z.ZodTypeAny, I extends z.ZodTypeAny>(
  e: E,
  o: O,
  i: I,
) =>
  z.object({
    entities: z.array(e),
    operations: z.array(o),
    invariants: z.array(i),
    stateMachines: z.array(StateMachineSchema),
    queryPatterns: z.array(QueryPatternSchema),
  });
/** v2 parts (upgraded in memory before being kept); v1 parts only in rows of checkpoint A. */
export const ReconstructedInputSchema = z.union([
  parts(ContractEntitySchema, OperationSchema, InvariantV2Schema),
  parts(ContractEntityV1Schema, OperationV1Schema, InvariantV1Schema),
]);
export type ReconstructedInput = z.infer<typeof ReconstructedInputSchema>;

export const StoredContractDraftSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('ai'),
    /** Hash of the prompt template the draft was written with. */
    promptHash: z.string(),
    model: z.string(),
    /** The revision the draft was first compiled into. */
    revision: z.number().int().min(1),
    draft: ContractDraftAiOutputSchema,
  }),
  z.object({
    kind: z.literal('reconstructed'),
    /** The stored revision (and its compiler) the input was rebuilt from. */
    fromRevision: z.number().int().min(1),
    compiler: z.string(),
    lost: z.array(LostDraftPartSchema),
    input: ReconstructedInputSchema,
  }),
  z.object({
    kind: z.literal('empty'),
    revision: z.number().int().min(1),
    reason: z.string(),
  }),
]);
export type StoredContractDraft = z.infer<typeof StoredContractDraftSchema>;
