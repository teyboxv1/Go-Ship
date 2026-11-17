import type { ContractField } from '@go-ship/schemas';

type Json = Record<string, unknown>;

/** JSON Schema for a column (transport type, not the database type). */
export function fieldSchema(f: ContractField): Json {
  switch (f.type) {
    case 'uuid':
    case 'ref':
      return { type: 'string', format: 'uuid' };
    case 'int':
      return { type: 'integer' };
    case 'money':
      return { type: 'integer', minimum: 0, description: 'Minor units (halalas, cents)' };
    case 'numeric':
      return { type: 'number' };
    case 'bool':
      return { type: 'boolean' };
    case 'date':
      return { type: 'string', format: 'date' };
    case 'timestamptz':
      return { type: 'string', format: 'date-time' };
    case 'enum':
      return { type: 'string', enum: f.enumValues ?? [] };
    case 'jsonb':
      return { type: ['object', 'array'] };
    default:
      return { type: 'string', maxLength: 2000 };
  }
}
