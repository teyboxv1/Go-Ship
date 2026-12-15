import { Body } from '@nestjs/common';
import { ApiBody } from '@nestjs/swagger';
import type { z } from 'zod';
import { toOpenApiSchema } from '../openapi/zod-schema';
import { ZodPipe } from './zod.pipe';

/** `@ZodBody(schema)`: validates the JSON body and documents it in OpenAPI, in one decorator. */
export function ZodBody(schema: z.ZodType): ParameterDecorator {
  return (target, key, index) => {
    Body(new ZodPipe(schema))(target, key, index);
    if (key === undefined) return;
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (descriptor)
      ApiBody({ required: true, schema: toOpenApiSchema(schema) })(target, key, descriptor);
  };
}
