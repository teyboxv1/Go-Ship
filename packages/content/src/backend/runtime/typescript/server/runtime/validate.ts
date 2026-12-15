import { z } from 'zod';
import type { Column, Entity, Operation, RuntimeContract } from './types';

function base(col: Column): z.ZodType {
  switch (col.type) {
    case 'uuid':
    case 'ref':
      return z.uuid();
    case 'int':
    case 'money':
      return z.number().int();
    case 'numeric':
      return z.number();
    case 'bool':
      return z.boolean();
    case 'date':
      return z.iso.date();
    case 'timestamptz':
      return z.iso.datetime({ offset: true });
    case 'jsonb':
      return z.unknown();
    case 'enum':
      return col.enumValues?.length ? z.enum(col.enumValues as [string, ...string[]]) : z.string();
    default:
      return z.string();
  }
}

/** The column's rules from the contract, applied before the database sees the value. */
function withChecks(schema: z.ZodType, col: Column, e: Entity): z.ZodType {
  let s = schema;
  for (const chk of e.checks.filter((x) => x.column === col.column)) {
    if (chk.kind === 'range' && s instanceof z.ZodNumber) {
      if (chk.min !== undefined) s = (s as z.ZodNumber).min(chk.min);
      if (chk.max !== undefined) s = (s as z.ZodNumber).max(chk.max);
    }
    if (chk.kind === 'length' && s instanceof z.ZodString && chk.max !== undefined)
      s = (s as z.ZodString).max(chk.max);
    if (chk.kind === 'in' && chk.values?.length) s = z.enum(chk.values as [string, ...string[]]);
  }
  return s;
}

function shape(e: Entity, inputs: Operation['inputs']) {
  const out: Record<string, z.ZodType> = {};
  for (const input of inputs) {
    const col = e.columns.find((x) => x.column === input.column);
    if (!col) continue;
    const s = withChecks(base(col), col, e);
    out[input.key] = col.nullable ? s.nullable().optional() : s;
  }
  return out;
}

/**
 * V1 (C5): what a status move takes besides the move (a condition note): its own inputs, each
 * optional, with types and limits from the contract. Other fields are ignored, as before.
 */
export const moveInputSchema = (e: Entity, op: Operation) =>
  z.object(shape(e, op.inputs)).partial();

/**
 * The request body an operation accepts: only its inputs (unknown fields are refused, so
 * nobody can send a status, price or owner), with types and limits from the contract. Lines
 * (an order's items) are a list of 1–100 objects; a row it points at (an address) is one object.
 */
export function inputSchema(c: RuntimeContract, e: Entity, op: Operation) {
  const out = shape(e, op.inputs);
  for (const n of op.nested) {
    const ne = c.entities[n.entity];
    if (!ne) continue;
    const item = z.strictObject(shape(ne, n.inputs));
    out[n.key] = n.link === 'child' ? z.array(item).min(1).max(100) : item;
  }
  return z.strictObject(out);
}
