import 'reflect-metadata';
import { type DynamicModule, type Type, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { ApiExceptionFilter } from './common/http/exception.filter';
import type { LogStream } from './common/logging/logger-options';
import { PinoNestLogger } from './common/logging/nest-logger';
import { serveOpenApi } from './common/openapi/openapi';
import { corsOptions } from './common/security/cors';
import { acceptJsonOnly, registerSecurityHeaders } from './common/security/headers';
import type { ApiConfig } from './config/api-config';
import { fastifyOptions } from './fastify-options';
import { PublicModule } from './profiles/public.module';

export interface CreateAppOptions {
  /** The root module; defaults to the public profile. Tests wrap it to add fixtures. */
  readonly root?: Type<unknown> | DynamicModule;
  /** Receives every log line (tests). Defaults to stdout. */
  readonly logStream?: LogStream;
}

/** Builds the initialised (not listening) app. Shared by `main.ts` and the tests. */
export async function createApp(
  config: ApiConfig,
  options: CreateAppOptions = {},
): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter(fastifyOptions(config, options.logStream));
  const fastify = adapter.getInstance();
  const app = await NestFactory.create<NestFastifyApplication>(
    options.root ?? PublicModule.register(config),
    adapter,
    // Fastify's own JSON parser (with bodyLimit) is used; Nest adds no url-encoded parser.
    { bodyParser: false, logger: new PinoNestLogger(fastify.log), abortOnError: false },
  );
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new ApiExceptionFilter());
  acceptJsonOnly(fastify);
  registerSecurityHeaders(fastify);
  app.enableCors(corsOptions(config.corsOrigins));
  if (config.openapiEnabled) serveOpenApi(app);
  await app.init();
  return app;
}
