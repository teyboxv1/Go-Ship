import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FixtureController, FixtureGreeter } from '../../testing/fixture.controller';
import { captureLogs, createTestApp } from '../../testing/test-app';

const SECRETS = [
  'Bearer-SECRET-1',
  'sid=SECRET-2',
  'ada@example.com',
  'tok-SECRET-3',
  'captcha-SECRET-4',
];

describe('structured logging', () => {
  const logs = captureLogs();
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await createTestApp({
      env: { LOG_LEVEL: 'trace' },
      controllers: [FixtureController],
      providers: [FixtureGreeter],
      logStream: logs,
    });
    await app.inject({
      method: 'GET',
      url: '/health?email=ada@example.com&token=tok-SECRET-3',
      headers: { authorization: 'Bearer-SECRET-1', cookie: 'sid=SECRET-2' },
    });
    await app.inject({
      method: 'POST',
      url: '/v1/fixture?captchaToken=captcha-SECRET-4',
      payload: { name: 'ada@example.com' },
    });
    await app.inject({ method: 'GET', url: '/v1/fixture/boom' });
    app
      .getHttpAdapter()
      .getInstance()
      .log.info(
        {
          req: { headers: { authorization: 'Bearer-SECRET-1' } },
          user: { email: 'ada@example.com', token: 'tok-SECRET-3' },
        },
        'direct log',
      );
  });
  afterAll(() => app.close());

  it('writes JSON lines with request ids and paths', () => {
    const lines = logs
      .text()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const request = lines.find(
      (line) => line.msg === 'incoming request' && line.req?.path === '/health',
    );
    expect(request).toMatchObject({ req: { method: 'GET', path: '/health' } });
    expect(request.reqId).toMatch(/^[0-9a-f-]{36}$/);
    expect(lines.some((line) => line.msg === 'request failed' && line.level === 50)).toBe(true);
  });

  it('contains no authorization, cookie, token, email or query values', () => {
    const text = logs.text();
    for (const secret of SECRETS) expect(text).not.toContain(secret);
    expect(text).toContain('[redacted]');
  });

  it('records no client IP address', () => {
    const text = logs.text();
    expect(text).not.toContain('remoteAddress');
    expect(text).not.toContain('127.0.0.1');
  });
});
