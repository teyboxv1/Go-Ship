import { DomainError } from '@go-ship/core';
import { Controller, Get } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FixtureController, FixtureGreeter } from './testing/fixture.controller';
import { createTestApp } from './testing/test-app';

@Controller('domain')
class DomainFixtureController {
  @Get('not-found')
  notFound(): never {
    throw new DomainError('NOT_FOUND', 'Thing not found');
  }
}

describe('HTTP pipeline (in-process, Fastify inject)', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await createTestApp({
      controllers: [FixtureController, DomainFixtureController],
      providers: [FixtureGreeter],
    });
  });
  afterAll(() => app.close());

  it('GET /health → 200 with no-store, nosniff, no-referrer and a request id', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('generates its own request id and ignores the client one', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-request-id': 'forged' },
    });
    expect(res.headers['x-request-id']).not.toBe('forged');
  });

  it('unknown route → 404 error body without internals', async () => {
    const res = await app.inject({ method: 'GET', url: '/nope?token=abc' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('serves versioned routes under /v1 only', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/fixture' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/fixture' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/v2/fixture' })).statusCode).toBe(404);
  });

  it('valid JSON body → parsed and typed', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/fixture', payload: { name: 'Ada' } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ name: 'Ada' });
  });

  it('invalid body → 400 with issues[].code from the schema', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/fixture',
      payload: { name: '', extra: true },
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error.code).toBe('VALIDATION');
    expect(body.error.issues.map((i: { code: string }) => i.code)).toContain(
      'fixture_body_invalid',
    );
  });

  it('oversized body → 413', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/fixture',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ name: 'x'.repeat(5000) }),
    });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toEqual({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' },
    });
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])(
    'non-JSON body (%s) → 415',
    async (type) => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/fixture',
        headers: { 'content-type': type },
        payload: 'name=Ada',
      });
      expect(res.statusCode).toBe(415);
      expect(res.json().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
    },
  );

  it('malformed JSON → 400 without parser details', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/fixture',
      headers: { 'content-type': 'application/json' },
      payload: '{"name":',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({
      error: { code: 'BAD_REQUEST', message: 'The request could not be read.' },
    });
  });

  it('DomainError NOT_FOUND → 404 with its code', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/domain/not-found' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Thing not found' } });
  });

  it('a thrown Error → generic 500 with the request id, no message or stack', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/fixture/boom' });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body).toEqual({
      error: {
        code: 'INTERNAL',
        message: 'Something went wrong. Please try again.',
        requestId: res.headers['x-request-id'],
      },
    });
    expect(res.body).not.toContain('hunter2');
    expect(res.body).not.toContain('at ');
  });
});
