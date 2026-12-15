import 'reflect-metadata';
import { createApp } from './app.factory';
import type { ApiConfig } from './config/api-config';
import { ConfigError, loadConfig } from './config/load-config';

function configOrExit(): ApiConfig {
  try {
    return loadConfig(process.env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const config = configOrExit();
  const app = await createApp(config);
  app.enableShutdownHooks();
  await app.listen({ port: config.port, host: config.host });
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`API failed to start: ${message}\n`);
  process.exit(1);
});
