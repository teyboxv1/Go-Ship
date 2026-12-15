import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { toOpenApiSchema } from '../../common/openapi/zod-schema';
import { type HealthResponse, HealthResponseSchema } from './health.schema';

/** `GET /health`: version-neutral liveness probe. */
@ApiTags('health')
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  @Get()
  @ApiOkResponse({
    description: 'The process is up.',
    schema: toOpenApiSchema(HealthResponseSchema, 'output'),
  })
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
