import { z } from 'zod';

/*
 * Waitlist contracts (docs/plans/marketing-app-architecture.md §6.2, §7.2). Enum values match the
 * planned database check constraints. Request bodies are in waitlist-requests.schema.ts.
 */

/**
 * Stable validation codes. Every issue a waitlist schema raises carries exactly one of these as
 * its message, one code per field, so a client can map it to copy in any locale.
 */
export const WAITLIST_ERROR = {
  email: 'email_invalid',
  locale: 'locale_invalid',
  source: 'source_invalid',
  marketingOptIn: 'marketing_opt_in_invalid',
  captchaToken: 'captcha_token_invalid',
  token: 'token_invalid',
  useCase: 'use_case_invalid',
  aiTool: 'ai_tool_invalid',
  preferencesEmpty: 'preferences_empty',
  noticeVersion: 'notice_version_invalid',
  oneClick: 'one_click_invalid',
  body: 'body_invalid',
} as const;
export type WaitlistErrorCode = (typeof WAITLIST_ERROR)[keyof typeof WAITLIST_ERROR];
export const WAITLIST_ERROR_CODES: readonly WaitlistErrorCode[] = Object.values(WAITLIST_ERROR);

export const WaitlistLocaleSchema = z.enum(['en', 'ar'], { error: WAITLIST_ERROR.locale });
export type WaitlistLocale = z.infer<typeof WaitlistLocaleSchema>;

export const WaitlistUseCaseSchema = z.enum(
  ['website', 'web_app', 'saas', 'internal_tool', 'other'],
  {
    error: WAITLIST_ERROR.useCase,
  },
);
export type WaitlistUseCase = z.infer<typeof WaitlistUseCaseSchema>;

export const WaitlistAiToolSchema = z.enum(
  ['claude_code', 'cursor', 'codex', 'lovable', 'replit', 'v0', 'base44', 'other', 'none'],
  { error: WAITLIST_ERROR.aiTool },
);
export type WaitlistAiTool = z.infer<typeof WaitlistAiToolSchema>;

/** `invited` and `joined` belong to the M7 invite bridge; they are defined now so the set is fixed. */
export const WaitlistStatusSchema = z.enum(['pending', 'verified', 'invited', 'joined']);
export type WaitlistStatus = z.infer<typeof WaitlistStatusSchema>;

export const WaitlistTokenPurposeSchema = z.enum(['verify', 'manage', 'delete', 'invite']);
export type WaitlistTokenPurpose = z.infer<typeof WaitlistTokenPurposeSchema>;

export const ConsentEventKindSchema = z.enum([
  'waitlist_notice',
  'marketing_opt_in',
  'marketing_opt_out',
]);
export type ConsentEventKind = z.infer<typeof ConsentEventKindSchema>;

export const SuppressionReasonSchema = z.enum(['deleted', 'complaint', 'hard_bounce']);
export type SuppressionReason = z.infer<typeof SuppressionReasonSchema>;

/** Longest raw email accepted at the boundary. The normalised address must also fit 254 (core). */
export const WAITLIST_EMAIL_INPUT_MAX = 320;
const CONTROL_OR_SPACE = /[\s\p{Cc}]/u;

/**
 * A structural pre-check only: one `@`, sane lengths, no spaces or control characters inside.
 * The authority is `normalizeEmail` in @go-ship/core/waitlist, which is stricter; whatever it
 * accepts, this accepts too (tested). The raw value is not changed here, so it can be stored
 * verbatim (repo rule 6).
 */
export const WaitlistEmailInputSchema = z
  .string({ error: WAITLIST_ERROR.email })
  .max(WAITLIST_EMAIL_INPUT_MAX, { error: WAITLIST_ERROR.email, abort: true })
  .refine(looksLikeEmail, { error: WAITLIST_ERROR.email });

function looksLikeEmail(raw: string): boolean {
  const s = raw.trim();
  if (s.length < 3 || s.length > 254 || CONTROL_OR_SPACE.test(s)) return false;
  const parts = s.split('@');
  if (parts.length !== 2) return false;
  const [local = '', domain = ''] = parts;
  return local.length >= 1 && local.length <= 64 && domain.includes('.') && !domain.endsWith('.');
}

/** A token as it appears in an emailed link: 32 random bytes, base64url without padding. */
export const WAITLIST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const WaitlistTokenSchema = z
  .string({ error: WAITLIST_ERROR.token })
  .regex(WAITLIST_TOKEN_PATTERN, { error: WAITLIST_ERROR.token });

/** Campaign source tag, e.g. `x.launch`; same pattern as the planned column check. */
export const WaitlistSourceSchema = z
  .string({ error: WAITLIST_ERROR.source })
  .regex(/^[a-z0-9_.-]{1,64}$/, { error: WAITLIST_ERROR.source });

/** Opaque anti-bot token. Verified by the captcha adapter in M5, never stored. */
export const WaitlistCaptchaTokenSchema = z
  .string({ error: WAITLIST_ERROR.captchaToken })
  .min(1, { error: WAITLIST_ERROR.captchaToken })
  .max(2048, { error: WAITLIST_ERROR.captchaToken });

/** Version of the privacy notice the person saw; server configuration (NOTICE_VERSION), not input. */
export const WaitlistNoticeVersionSchema = z
  .string({ error: WAITLIST_ERROR.noticeVersion })
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, { error: WAITLIST_ERROR.noticeVersion });

/** One append-only consent record. The time is set by the database when it is written. */
export const WaitlistConsentEventSchema = z.strictObject({
  kind: ConsentEventKindSchema,
  noticeVersion: WaitlistNoticeVersionSchema,
});
export type WaitlistConsentEvent = z.infer<typeof WaitlistConsentEventSchema>;

/*
 * Public responses. They never say whether an address is known, verified or suppressed.
 * Register and deletion request: always `{ ok: true }`. Verify: `verified` or `invalid`, with
 * no reason. Preferences, unsubscribe and deletion confirmation have no body.
 */
export const WaitlistAcceptedResponseSchema = z.strictObject({ ok: z.literal(true) });
export type WaitlistAcceptedResponse = z.infer<typeof WaitlistAcceptedResponseSchema>;

export const WaitlistVerifyResponseSchema = z.strictObject({
  state: z.enum(['verified', 'invalid']),
});
export type WaitlistVerifyResponse = z.infer<typeof WaitlistVerifyResponseSchema>;
