import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './load-config';

const BASE = { API_PROFILE: 'public' };
const PRODUCTION = {
  API_PROFILE: 'public',
  NODE_ENV: 'production',
  CORS_ORIGINS: 'https://go-ship.example',
  CLIENT_IP_HEADER: 'cf-connecting-ip',
};

function problems(env: Record<string, string | undefined>): readonly string[] {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
  throw new Error('expected a ConfigError');
}

describe('loadConfig', () => {
  it('applies defaults outside production', () => {
    expect(loadConfig(BASE)).toEqual({
      profile: 'public',
      nodeEnv: 'development',
      port: 3100,
      host: '0.0.0.0',
      logLevel: 'info',
      corsOrigins: [],
      clientIpHeader: null,
      openapiEnabled: true,
    });
  });

  it('returns a frozen object with a frozen origin list', () => {
    const config = loadConfig({
      ...BASE,
      CORS_ORIGINS: 'https://a.example, https://b.example:8443',
    });
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.corsOrigins)).toBe(true);
    expect(config.corsOrigins).toEqual(['https://a.example', 'https://b.example:8443']);
  });

  it('accepts a complete production environment and turns OpenAPI off by default', () => {
    const config = loadConfig(PRODUCTION);
    expect(config.openapiEnabled).toBe(false);
    expect(config.clientIpHeader).toBe('cf-connecting-ip');
    expect(loadConfig({ ...PRODUCTION, OPENAPI_ENABLED: 'true' }).openapiEnabled).toBe(true);
  });

  it('treats empty strings as unset', () => {
    expect(loadConfig({ ...BASE, PORT: '', LOG_LEVEL: '' })).toMatchObject({
      port: 3100,
      logLevel: 'info',
    });
  });

  it.each([
    [{ ...PRODUCTION, CORS_ORIGINS: undefined }, 'CORS_ORIGINS: is required in production'],
    [{ ...PRODUCTION, CLIENT_IP_HEADER: undefined }, 'CLIENT_IP_HEADER: is required in production'],
    [
      { ...BASE, API_PROFILE: 'app' },
      'API_PROFILE: must be "public" (the only profile in this build)',
    ],
    [{}, 'API_PROFILE: must be "public" (the only profile in this build)'],
  ])('refuses %o', (env, problem) => {
    expect(problems(env)).toContain(problem);
  });

  it.each(['https://a.example/', 'https://a.example/path', '*', 'null', 'a.example'])(
    'refuses the CORS origin %s',
    (origin) => {
      expect(problems({ ...BASE, CORS_ORIGINS: origin })[0]).toMatch(
        /^CORS_ORIGINS\.0: must list exact origins/,
      );
    },
  );

  it('lists every problem at once and never echoes values', () => {
    const error = (() => {
      try {
        loadConfig({
          API_PROFILE: 'secret-profile',
          PORT: '99999',
          OPENAPI_ENABLED: 'yes',
          LOG_LEVEL: 'loud',
        });
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(ConfigError);
    const message = (error as ConfigError).message;
    expect((error as ConfigError).problems).toHaveLength(4);
    expect(message).toContain('API_PROFILE');
    expect(message).toContain('PORT');
    expect(message).not.toContain('secret-profile');
    expect(message).not.toContain('loud');
  });

  it('ignores variables it does not know', () => {
    expect(() =>
      loadConfig({ ...BASE, GO_SHIP_DB_PATH: 'x', ANTHROPIC_API_KEY: 'y' }),
    ).not.toThrow();
  });
});
