import { z } from 'zod';
import { FieldRefSchema } from './backend-contract-v2.schema';

/*
 * Typed rule kinds (fix plan C3, plan `2026-12-c3-plan.md` §4 and §10). A closed set: every
 * business rule is one of the kinds Go Ship compiles, a link to the C2 grants that enforce it, an
 * implementation contract the coding tool writes, or unresolved (a person decides, and the
 * operations it governs stay held). Every name in a spec is a resolved reference into the
 * contract; nothing here is SQL or free text that code would interpret.
 *
 * C3-A types rules only. No kind is compiled or releases anything until C3-B/C/D.
 */

/** The kinds Go Ship compiles (C3-B database kinds, C3-C server kinds). */
export const COMPILED_KINDS = [
  'unique',
  'check',
  'exclusion',
  'reference',
  'immutable',
  'transition',
  'capacity',
  'precondition',
  'derived',
] as const;
/** Implementation contracts: never more than `claimed` (plan §10.4). */
export const CONTRACT_KINDS = ['service', 'job', 'external'] as const;

export const RuleKindSchema = z.enum([...COMPILED_KINDS, 'grant', ...CONTRACT_KINDS]);
export type RuleKind = z.infer<typeof RuleKindSchema>;

/** A row is in one of these states (the field is a state-machine field or an enum). */
export const StateWhereSchema = z.object({
  field: FieldRefSchema,
  in: z.array(z.string()).min(1),
});
export type StateWhere = z.infer<typeof StateWhereSchema>;

export const ComparatorSchema = z.enum(['<', '<=', '>', '>=', '=', '<>']);
export type Comparator = z.infer<typeof ComparatorSchema>;

export const CheckTestSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('range'), min: z.number().nullable(), max: z.number().nullable() }),
  z.object({ op: z.literal('length'), max: z.number().int().positive() }),
  z.object({ op: z.literal('in'), values: z.array(z.string()).min(1) }),
  z.object({ op: z.literal('compare'), comparator: ComparatorSchema, other: FieldRefSchema }),
]);
export type CheckTest = z.infer<typeof CheckTestSchema>;

/**
 * Capacity accounting (plan §10.1). `total`: the limit is the whole capacity and is never written
 * by an operation; the sum of active quantities stays ≤ it. `remaining`: the limit is a counter of
 * what is left, decremented under the parent lock and given back by every `releasedBy` move.
 */
export const CapacityLimitSchema = z.object({
  model: z.enum(['total', 'remaining']),
  source: z.discriminatedUnion('from', [
    z.object({ from: z.literal('const'), value: z.number().int().positive() }),
    z.object({ from: z.literal('field'), field: FieldRefSchema }),
  ]),
});
export type CapacityLimit = z.infer<typeof CapacityLimitSchema>;

/** A state move `from>to` on the counted entity's state field. */
export const MoveSchema = z.object({ from: z.string(), to: z.string() });

export const PreconditionTestSchema = z.discriminatedUnion('form', [
  /** At least / at most n child rows (optionally in a state) point at the operation's row. */
  z.object({
    form: z.literal('count'),
    child: z.string(),
    link: FieldRefSchema,
    where: StateWhereSchema.nullable(),
    comparator: ComparatorSchema,
    n: z.number().int().min(0),
  }),
  /** A row reached through `path` has its `field` in (or not in) these values. */
  z.object({
    form: z.literal('linked'),
    path: z.array(FieldRefSchema).min(1),
    field: FieldRefSchema,
    test: z.enum(['in', 'not-in']),
    values: z.array(z.string()).min(1),
  }),
  /** The caller is (or is not) the user stored at the end of `path`. */
  z.object({
    form: z.literal('actor'),
    path: z.array(FieldRefSchema).min(1),
    test: z.enum(['is', 'is-not']),
  }),
]);
export type PreconditionTest = z.infer<typeof PreconditionTestSchema>;

export const RuleSpecSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('unique'),
    entity: z.string(),
    fields: z.array(FieldRefSchema).min(1),
    where: StateWhereSchema.nullable(),
  }),
  z.object({ kind: z.literal('check'), field: FieldRefSchema, test: CheckTestSchema }),
  z.object({
    kind: z.literal('exclusion'),
    entity: z.string(),
    resource: FieldRefSchema,
    start: FieldRefSchema,
    end: FieldRefSchema,
    activeWhere: StateWhereSchema.nullable(),
  }),
  z.object({ kind: z.literal('reference'), from: FieldRefSchema, to: z.string() }),
  z.object({
    kind: z.literal('immutable'),
    entity: z.string(),
    /** Empty: the whole row (no update, no delete). */
    fields: z.array(FieldRefSchema),
    after: StateWhereSchema.nullable(),
  }),
  z.object({
    kind: z.literal('transition'),
    field: FieldRefSchema,
    /** Only these moves are legal; each by its roles, through its operation. */
    moves: z.array(MoveSchema.extend({ roles: z.array(z.string()), operation: z.string() })).min(1),
  }),
  z.object({
    kind: z.literal('capacity'),
    counted: z.string(),
    parent: FieldRefSchema,
    limit: CapacityLimitSchema,
    quantity: z.discriminatedUnion('from', [
      z.object({ from: z.literal('const'), value: z.literal(1) }),
      z.object({ from: z.literal('field'), field: FieldRefSchema }),
    ]),
    active: StateWhereSchema.nullable(),
    releasedBy: z.array(MoveSchema),
    operations: z.array(z.string()).min(1),
  }),
  z.object({
    kind: z.literal('precondition'),
    operation: z.string(),
    /** Only this state move of the operation is guarded (null: every call). */
    move: MoveSchema.nullable(),
    test: PreconditionTestSchema,
  }),
  z.object({
    kind: z.literal('derived'),
    field: FieldRefSchema,
    /** snapshot: copied from a linked row's field when written; total: sum of child lines. */
    from: z.discriminatedUnion('as', [
      z.object({
        as: z.literal('snapshot'),
        path: z.array(FieldRefSchema).min(1),
        field: FieldRefSchema,
      }),
      z.object({
        as: z.literal('total'),
        child: z.string(),
        link: FieldRefSchema,
        sum: FieldRefSchema,
      }),
    ]),
  }),
  /** An authorization rule: enforced by these C2 grants (plan §10.3). Never by text alone. */
  z.object({
    kind: z.literal('grant'),
    entities: z.array(z.string()).min(1),
    grants: z.array(z.string()).min(1),
  }),
  z.object({
    kind: z.enum(CONTRACT_KINDS),
    operation: z.string().nullable(),
    /** The observable outcome the generated test asserts (C3-F); '' when none can be stated. */
    outcome: z.string(),
  }),
]);
export type RuleSpec = z.infer<typeof RuleSpecSchema>;

/**
 * How a rule was typed. typed = a compiled kind or a grant link; contract = an implementation
 * contract; unresolved = it could not be typed (a decision exists; its operations stay held).
 */
export const RuleTypingSchema = z.object({
  state: z.enum(['typed', 'contract', 'unresolved']),
  /** draft = the AI's typed spec, resolved; structure = Go Ship's own structures; history = kept from a stored revision. */
  basis: z.enum(['draft', 'structure', 'history', 'none']),
  reasons: z.array(z.string()).default([]),
});
export type RuleTyping = z.infer<typeof RuleTypingSchema>;
