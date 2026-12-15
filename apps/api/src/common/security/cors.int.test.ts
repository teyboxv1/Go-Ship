import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createTestApp, TEST_ORIGIN } from '../../testing/test-app';

const preflight = (origin: string) => ({
  method: 'OPTIONS' as const,
  url: '/health',
  headers: {
    origin,
    'access-control-request-method': 'POST',
    'access-control-request-headers': 'content-type',
  },
});

describe('CORS', () => {
  let app: NestFastifyApplication;
  let closed: NestFastifyApplication;
  beforeAll(async () => {
    app = await createTestApp();
    closed = await createTestApp({ env: { CORS_ORIGINS: '' } });
  });
  afterAll(async () => {
    await app.close();
    await closed.close();
  });

  it('a preflight from the allowed origin passes', async () => {
    const res = await app.inject(preflight(TEST_ORIGIN));
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(TEST_ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it.each(['https://evil.example', 'https://allowed.example.evil', 'null'])(
    'a preflight from %s gets no access-control-allow-origin',
    async (origin) => {
      const res = await app.inject(preflight(origin));
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    },
  );

  it('a simple request from a foreign origin gets no access-control-allow-origin', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.example' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('an empty allow-list refuses every origin', async () => {
    const res = await closed.inject(preflight(TEST_ORIGIN));
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
