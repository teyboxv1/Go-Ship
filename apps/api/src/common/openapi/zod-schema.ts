import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';

/** A Zod schema as an OpenAPI 3.0 schema object (request bodies document their input side). */
export function toOpenApiSchema(schema: z.ZodType, io: 'input' | 'output' = 'input'): SchemaObject {
  const json = { ...z.toJSONSchema(schema, { target: 'openapi-3.0', io, unrepresentable: 'any' }) };
  delete json.$schema;
  // Zod's JSONSchema and Swagger's SchemaObject type the same JSON data differently (e.g. boolean
  // sub-schemas); target openapi-3.0 emits none, and openapi.int.test.ts snapshots the result.
  return json as SchemaObject;
}
