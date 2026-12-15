import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';

export const OPENAPI_PATH = '/openapi.json';

/** The OpenAPI document of every route in the running app. */
export function buildOpenApiDocument(app: NestFastifyApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Go Ship API')
    .setDescription('Public profile: the only routes this deployment serves.')
    .setVersion('1')
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** Serves the document as JSON only (no UI, no static files). */
export function serveOpenApi(app: NestFastifyApplication): void {
  const document = buildOpenApiDocument(app);
  app
    .getHttpAdapter()
    .getInstance()
    .get(OPENAPI_PATH, async () => document);
}
