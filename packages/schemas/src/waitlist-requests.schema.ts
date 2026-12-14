import { z } from 'zod';
import {
  WAITLIST_ERROR,
  WaitlistAiToolSchema,
  WaitlistCaptchaTokenSchema,
  WaitlistEmailInputSchema,
  WaitlistLocaleSchema,
  WaitlistSourceSchema,
  WaitlistTokenSchema,
  WaitlistUseCaseSchema,
} from './waitlist.schema';

/*
 * Waitlist request bodies (docs/plans/marketing-app-architecture.md §6.2). Every object is strict:
 * an unknown field is rejected, so no free-text or extra personal data can slip in. The only
 * personal data accepted anywhere is the email address.
 */

const strict = <T extends z.core.$ZodLooseShape>(shape: T) =>
  z.strictObject(shape, { error: WAITLIST_ERROR.body });

/** Marketing consent: a separate, optional choice. Absent means no (never pre-ticked). */
const MarketingOptInSchema = z.boolean({ error: WAITLIST_ERROR.marketingOptIn });

/** Join the waitlist. */
export const WaitlistRegisterRequestSchema = strict({
  email: WaitlistEmailInputSchema,
  locale: WaitlistLocaleSchema,
  source: WaitlistSourceSchema.optional(),
  marketingOptIn: MarketingOptInSchema.default(false),
  captchaToken: WaitlistCaptchaTokenSchema,
});
export type WaitlistRegisterRequest = z.infer<typeof WaitlistRegisterRequestSchema>;

/** Confirm the address with the emailed `verify` token. */
export const WaitlistVerifyRequestSchema = strict({ token: WaitlistTokenSchema });
export type WaitlistVerifyRequest = z.infer<typeof WaitlistVerifyRequestSchema>;

/** Change the optional profile (enums only) or marketing consent, with the `manage` token. */
export const WaitlistPreferencesRequestSchema = strict({
  token: WaitlistTokenSchema,
  useCase: WaitlistUseCaseSchema.optional(),
  aiTool: WaitlistAiToolSchema.optional(),
  marketingOptIn: MarketingOptInSchema.optional(),
}).refine(
  (r) => r.useCase !== undefined || r.aiTool !== undefined || r.marketingOptIn !== undefined,
  {
    error: WAITLIST_ERROR.preferencesEmpty,
  },
);
export type WaitlistPreferencesRequest = z.infer<typeof WaitlistPreferencesRequestSchema>;
export type WaitlistPreferenceChanges = Omit<WaitlistPreferencesRequest, 'token'>;

/** Stop marketing email, with the `manage` token from the email or the manage page. */
export const WaitlistUnsubscribeRequestSchema = strict({ token: WaitlistTokenSchema });
export type WaitlistUnsubscribeRequest = z.infer<typeof WaitlistUnsubscribeRequestSchema>;

/**
 * RFC 8058 one-click unsubscribe: the mail client POSTs this exact form body; the token is in
 * the List-Unsubscribe URL. Parsing the form and the URL is the route handler's job (M5).
 */
export const WaitlistOneClickUnsubscribeSchema = strict({
  'List-Unsubscribe': z.literal('One-Click', { error: WAITLIST_ERROR.oneClick }),
});

/** Ask for deletion: a `delete` token is emailed to the address if it is on the list. */
export const WaitlistDeletionRequestSchema = strict({
  email: WaitlistEmailInputSchema,
  captchaToken: WaitlistCaptchaTokenSchema,
});
export type WaitlistDeletionRequest = z.infer<typeof WaitlistDeletionRequestSchema>;

/** Confirm deletion with the emailed `delete` token. */
export const WaitlistDeletionConfirmSchema = strict({ token: WaitlistTokenSchema });
export type WaitlistDeletionConfirm = z.infer<typeof WaitlistDeletionConfirmSchema>;
