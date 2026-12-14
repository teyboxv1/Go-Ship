import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FixtureController, FixtureGreeter } from '../../testing/fixture.controller';
import { createTestApp } from '../../testing/test-app';

describe('OpenAPI', () => {
  let enabled: NestFastifyApplication;
  let disabled: NestFastifyApplication;
  beforeAll(async () => {
    enabled = await createTestApp();
    disabled = await createTestApp({ env: { OPENAPI_ENABLED: 'false' } });
  });
  afterAll(async () => {
    await enabled.close();
    await disabled.close();
  });

  it('serves the public profile document (snapshot)', async () => {
    const res = await enabled.inject({ method: 'GET', url: '/openapi.json' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const document = res.json();
    expect(Object.keys(document.paths)).toEqual(['/health']);
    expect(document).toMatchSnapshot();
  });

  it('is 404 when disabled', async () => {
    const res = await disabled.inject({ method: 'GET', url: '/openapi.json' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });

  it('documents @ZodBody request bodies from the Zod schema (no decorator metadata needed)', async () => {
    const app = await createTestApp({
      controllers: [FixtureController],
      providers: [FixtureGreeter],
    });
    const document = (await app.inject({ method: 'GET', url: '/openapi.json' })).json();
    await app.close();
    expect(document.paths['/v1/fixture'].post.requestBody).toEqual({
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: { name: { type: 'string', minLength: 1 } },
            required: ['name'],
            additionalProperties: false,
          },
        },
      },
    });
  });
});
