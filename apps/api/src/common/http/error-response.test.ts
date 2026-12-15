import { DomainError } from '@go-ship/core';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { asDomainError, domainStatus } from './domain-status';
import { toErrorResponse } from './error-response';
import { RequestValidationError } from './request-validation.error';

describe('asDomainError', () => {
  it('recognises the real DomainError from @go-ship/core', () => {
    expect(asDomainError(new DomainError('NOT_FOUND', 'Project not found'))).toEqual({
      code: 'NOT_FOUND',
      message: 'Project not found',
    });
  });

  it.each([new Error('x'), { name: 'DomainError', code: 'NOT_FOUND' }, 'DomainError', null])(
    'ignores %o',
    (value) => expect(asDomainError(value)).toBeNull(),
  );
});

describe('domainStatus', () => {
  it.each([
    ['VALIDATION', 400],
    ['UNAUTHORIZED', 401],
    ['NOT_FOUND', 404],
    ['INVALID_STATE', 409],
    ['CONFLICT', 409],
    ['AI_FAILURE', 502],
    ['AI_NOT_CONFIGURED', 503],
    ['AI_HOST_REQUIRED', 501],
    ['SOMETHING_NEW', 400],
  ])('%s → %i (same table as apps/web)', (code, status) => expect(domainStatus(code)).toBe(status));
});

describe('toErrorResponse', () => {
  it('maps validation errors to 400 with issues', () => {
    const response = toErrorResponse(new RequestValidationError([{ path: 'a', code: 'x' }]), 'r1');
    expect(response).toEqual({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION',
          message: 'The request is invalid.',
          issues: [{ path: 'a', code: 'x' }],
        },
      },
    });
  });

  it('maps a DomainError to its status, code and message', () => {
    expect(toErrorResponse(new DomainError('CONFLICT', 'Already done'), 'r1')).toEqual({
      status: 409,
      body: { error: { code: 'CONFLICT', message: 'Already done' } },
    });
  });

  it('uses fixed messages for Nest and Fastify client errors', () => {
    expect(toErrorResponse(new NotFoundException('Cannot GET /secret?x=1'), 'r1').body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Not found.' },
    });
    expect(
      toErrorResponse(new BadRequestException('raw parser text'), 'r1').body.error.message,
    ).toBe('The request could not be read.');
    const fastifyError = Object.assign(new Error('Request body is too large'), { statusCode: 413 });
    expect(toErrorResponse(fastifyError, 'r1')).toMatchObject({
      status: 413,
      body: { error: { code: 'PAYLOAD_TOO_LARGE' } },
    });
  });

  it('hides unknown and 5xx errors behind a generic 500 with the request id', () => {
    for (const error of [
      new Error('password=hunter2'),
      Object.assign(new Error('x'), { statusCode: 503 }),
      42,
    ]) {
      expect(toErrorResponse(error, 'req-9')).toEqual({
        status: 500,
        body: {
          error: {
            code: 'INTERNAL',
            message: 'Something went wrong. Please try again.',
            requestId: 'req-9',
          },
        },
      });
    }
  });
});
