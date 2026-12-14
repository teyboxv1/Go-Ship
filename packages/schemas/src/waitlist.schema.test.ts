import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  WAITLIST_ERROR,
  WAITLIST_ERROR_CODES,
  WaitlistAcceptedResponseSchema,
  WaitlistEmailInputSchema,
  WaitlistNoticeVersionSchema,
  WaitlistStatusSchema,
  WaitlistTokenPurposeSchema,
  WaitlistVerifyResponseSchema,
} from './waitlist.schema';
import {
  WaitlistDeletionConfirmSchema,
  WaitlistDeletionRequestSchema,
  WaitlistOneClickUnsubscribeSchema,
  WaitlistPreferencesRequestSchema,
  WaitlistRegisterRequestSchema,
  WaitlistUnsubscribeRequestSchema,
  WaitlistVerifyRequestSchema,
} from './waitlist-requests.schema';

const TOKEN = 'A'.repeat(21) + '_-' + 'z9'.repeat(10);
const register = { email: 'ana@example.com', locale: 'en', captchaToken: 'cf-token' };

function codes(schema: z.ZodType, input: unknown): string[] {
  const r = schema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}

describe('waitlist registration request', () => {
  it('accepts the minimal body and defaults marketing consent to false', () => {
    const r = WaitlistRegisterRequestSchema.parse(register);
    expect(r.marketingOptIn).toBe(false);
    expect(r.source).toBeUndefined();
  });

  it('keeps the email exactly as typed (no trimming or lowercasing at the boundary)', () => {
    expect(
      WaitlistRegisterRequestSchema.parse({ ...register, email: '  Ana@Example.COM ' }).email,
    ).toBe('  Ana@Example.COM ');
  });

  it('takes an explicit opt-in and a campaign source', () => {
    const r = WaitlistRegisterRequestSchema.parse({
      ...register,
      marketingOptIn: true,
      source: 'x.launch-1',
    });
    expect(r).toMatchObject({ marketingOptIn: true, source: 'x.launch-1' });
  });

  it.each([
    [{ ...register, email: 'no-at-sign' }, WAITLIST_ERROR.email],
    [{ ...register, email: 'a@b@example.com' }, WAITLIST_ERROR.email],
    [{ ...register, email: 'ana smith@example.com' }, WAITLIST_ERROR.email],
    [{ ...register, email: 'ana@localhost' }, WAITLIST_ERROR.email],
    [{ ...register, email: `${'a'.repeat(65)}@example.com` }, WAITLIST_ERROR.email],
    [{ ...register, email: `a@${'b'.repeat(320)}.com` }, WAITLIST_ERROR.email],
    [{ ...register, email: 42 }, WAITLIST_ERROR.email],
    [{ ...register, locale: 'fr' }, WAITLIST_ERROR.locale],
    [{ ...register, source: 'Has Spaces' }, WAITLIST_ERROR.source],
    [{ ...register, source: 'a'.repeat(65) }, WAITLIST_ERROR.source],
    [{ ...register, marketingOptIn: 'true' }, WAITLIST_ERROR.marketingOptIn],
    [{ ...register, captchaToken: '' }, WAITLIST_ERROR.captchaToken],
    [{ ...register, captchaToken: 'x'.repeat(2049) }, WAITLIST_ERROR.captchaToken],
    [{ ...register, name: 'Ana' }, WAITLIST_ERROR.body],
    [{ ...register, idea: 'A salon booking app' }, WAITLIST_ERROR.body],
  ])('rejects %j with %s', (input, code) => {
    expect(codes(WaitlistRegisterRequestSchema, input)).toEqual([code]);
  });

  it('rejects a missing email or captcha token with their own codes', () => {
    expect(codes(WaitlistRegisterRequestSchema, { locale: 'en' })).toEqual([
      WAITLIST_ERROR.email,
      WAITLIST_ERROR.captchaToken,
    ]);
  });
});

describe('token-only requests (verify, unsubscribe, deletion confirmation)', () => {
  const schemas = [
    WaitlistVerifyRequestSchema,
    WaitlistUnsubscribeRequestSchema,
    WaitlistDeletionConfirmSchema,
  ];

  it.each(schemas.map((s, i) => [i, s] as const))(
    'schema %i accepts a 43-character base64url token',
    (_i, s) => {
      expect(s.parse({ token: TOKEN })).toEqual({ token: TOKEN });
    },
  );

  it.each([TOKEN.slice(1), `${TOKEN}A`, `${TOKEN.slice(1)}=`, `${TOKEN.slice(1)}+`, '', 7])(
    'rejects the malformed token %j',
    (token) => {
      for (const s of schemas) expect(codes(s, { token })).toEqual([WAITLIST_ERROR.token]);
    },
  );

  it('rejects extra fields', () => {
    for (const s of schemas)
      expect(codes(s, { token: TOKEN, email: 'a@b.co' })).toEqual([WAITLIST_ERROR.body]);
  });
});

describe('preferences request', () => {
  it('accepts enum-only changes', () => {
    expect(
      WaitlistPreferencesRequestSchema.parse({ token: TOKEN, useCase: 'saas', aiTool: 'cursor' }),
    ).toEqual({
      token: TOKEN,
      useCase: 'saas',
      aiTool: 'cursor',
    });
    expect(
      WaitlistPreferencesRequestSchema.parse({ token: TOKEN, marketingOptIn: false })
        .marketingOptIn,
    ).toBe(false);
  });

  it('rejects an empty change, values outside the enums and free text', () => {
    expect(codes(WaitlistPreferencesRequestSchema, { token: TOKEN })).toEqual([
      WAITLIST_ERROR.preferencesEmpty,
    ]);
    expect(codes(WaitlistPreferencesRequestSchema, { token: TOKEN, useCase: 'blog' })).toEqual([
      WAITLIST_ERROR.useCase,
    ]);
    expect(codes(WaitlistPreferencesRequestSchema, { token: TOKEN, aiTool: 'copilot' })).toEqual([
      WAITLIST_ERROR.aiTool,
    ]);
    expect(
      codes(WaitlistPreferencesRequestSchema, { token: TOKEN, aiTool: 'none', note: 'hi' }),
    ).toEqual([WAITLIST_ERROR.body]);
  });
});

describe('deletion request and one-click unsubscribe', () => {
  it('needs only an email and a captcha token', () => {
    expect(WaitlistDeletionRequestSchema.parse({ email: 'a@b.co', captchaToken: 't' })).toEqual({
      email: 'a@b.co',
      captchaToken: 't',
    });
    expect(codes(WaitlistDeletionRequestSchema, { email: 'a@b.co' })).toEqual([
      WAITLIST_ERROR.captchaToken,
    ]);
  });

  it('accepts only the exact RFC 8058 body', () => {
    expect(
      WaitlistOneClickUnsubscribeSchema.safeParse({ 'List-Unsubscribe': 'One-Click' }).success,
    ).toBe(true);
    expect(codes(WaitlistOneClickUnsubscribeSchema, { 'List-Unsubscribe': 'one-click' })).toEqual([
      WAITLIST_ERROR.oneClick,
    ]);
  });
});

describe('enums, notice version and public responses', () => {
  it('fixes the lifecycle statuses and token purposes', () => {
    expect(WaitlistStatusSchema.options).toEqual(['pending', 'verified', 'invited', 'joined']);
    expect(WaitlistTokenPurposeSchema.options).toEqual(['verify', 'manage', 'delete', 'invite']);
  });

  it('accepts version tags and rejects free text', () => {
    expect(WaitlistNoticeVersionSchema.safeParse('2026-12-01').success).toBe(true);
    expect(WaitlistNoticeVersionSchema.safeParse('v1.2').success).toBe(true);
    expect(codes(WaitlistNoticeVersionSchema, 'the new one')).toEqual([
      WAITLIST_ERROR.noticeVersion,
    ]);
    expect(codes(WaitlistNoticeVersionSchema, '')).toEqual([WAITLIST_ERROR.noticeVersion]);
  });

  it('public responses carry no detail beyond ok / verified / invalid', () => {
    expect(WaitlistAcceptedResponseSchema.safeParse({ ok: true }).success).toBe(true);
    expect(WaitlistAcceptedResponseSchema.safeParse({ ok: true, existing: true }).success).toBe(
      false,
    );
    expect(WaitlistVerifyResponseSchema.safeParse({ state: 'invalid' }).success).toBe(true);
    expect(
      WaitlistVerifyResponseSchema.safeParse({ state: 'invalid', reason: 'expired' }).success,
    ).toBe(false);
    expect(WaitlistVerifyResponseSchema.safeParse({ state: 'expired' }).success).toBe(false);
  });

  it('every message a waitlist schema raises is a known code', () => {
    const inputs: [z.ZodType, unknown][] = [
      [WaitlistRegisterRequestSchema, {}],
      [
        WaitlistRegisterRequestSchema,
        { ...register, locale: 1, source: 1, marketingOptIn: 1, x: 1 },
      ],
      [WaitlistPreferencesRequestSchema, { token: 1, useCase: 1, aiTool: 1, marketingOptIn: 1 }],
      [WaitlistDeletionRequestSchema, null],
      [WaitlistEmailInputSchema, ' '],
    ];
    for (const [schema, input] of inputs) {
      const found = codes(schema, input);
      expect(found.length).toBeGreaterThan(0);
      for (const c of found) expect(WAITLIST_ERROR_CODES).toContain(c);
    }
  });
});
