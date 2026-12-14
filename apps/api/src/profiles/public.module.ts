import { type DynamicModule, Module } from '@nestjs/common';
import type { ApiConfig } from '../config/api-config';
import { ConfigModule } from '../config/config.module';
import { HealthModule } from '../modules/health/health.module';

/**
 * The `public` deployment profile: the only modules the internet-facing API loads.
 * No product module, product database, compiler or AI code may be imported here (ADR-005);
 * `scripts/check-api-bundle.mjs` verifies the built bundle. M5 adds the waitlist module.
 */
@Module({})
export class PublicModule {
  static register(config: ApiConfig): DynamicModule {
    return { module: PublicModule, imports: [ConfigModule.register(config), HealthModule] };
  }
}
