import { type DynamicModule, Global, Module } from '@nestjs/common';
import { API_CONFIG } from '../common/di/tokens';
import type { ApiConfig } from './api-config';

/** Provides the frozen `ApiConfig` under the `API_CONFIG` token to every module. */
@Global()
@Module({})
export class ConfigModule {
  static register(config: ApiConfig): DynamicModule {
    return {
      module: ConfigModule,
      global: true,
      providers: [{ provide: API_CONFIG, useValue: config }],
      exports: [API_CONFIG],
    };
  }
}
