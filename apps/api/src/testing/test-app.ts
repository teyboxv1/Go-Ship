import { type DynamicModule, Module, type Provider, type Type } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp } from '../app.factory';
import type { LogStream } from '../common/logging/logger-options';
import { loadConfig } from '../config/load-config';
import { PublicModule } from '../profiles/public.module';

export const TEST_ORIGIN = 'https://allowed.example';

/** A valid test environment; each test overrides what it exercises. */
export const TEST_ENV: Readonly<Record<string, string>> = {
  API_PROFILE: 'public',
  NODE_ENV: 'test',
  CORS_ORIGINS: TEST_ORIGIN,
  LOG_LEVEL: 'silent',
};

@Module({})
class TestRootModule {}

export interface TestAppOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly controllers?: readonly Type<unknown>[];
  readonly providers?: readonly Provider[];
  readonly logStream?: LogStream;
}

/** The real app (createApp), with optional fixture controllers, ready for Fastify `inject`. */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestFastifyApplication> {
  const config = loadConfig({ ...TEST_ENV, ...options.env });
  const root: DynamicModule = {
    module: TestRootModule,
    imports: [PublicModule.register(config)],
    controllers: [...(options.controllers ?? [])],
    providers: [...(options.providers ?? [])],
  };
  const app = await createApp(config, { root, logStream: options.logStream });
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

/** Collects log lines for assertions. */
export function captureLogs(): LogStream & { readonly text: () => string } {
  const lines: string[] = [];
  return { write: (line: string) => void lines.push(line), text: () => lines.join('') };
}
