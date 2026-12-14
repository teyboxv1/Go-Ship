/*
 * The one key that identifies a waitlist address (`email_normalized`, unique in M4).
 *
 * Policy (docs/plans/marketing-app-architecture.md §7.2, §10.2):
 * - trim surrounding whitespace, Unicode NFC, lowercase (locale-independent);
 * - no provider-specific folding: Gmail dots and `+tags` are kept, so `a.b+x@gmail.com` and
 *   `ab@gmail.com` are different entries;
 * - the domain may be internationalised; it is stored in its ASCII (A-label) form using the
 *   WHATWG URL host parser (UTS #46), so `bücher.de` and `xn--bcher-kva.de` are one key;
 * - the local part must be ASCII (dot-atom); non-ASCII local parts need SMTPUTF8, which the
 *   email path does not assume.
 * The function is deterministic and idempotent: normalizing its output returns the output.
 */

export type EmailRejection =
  'empty' | 'too_long' | 'not_one_at' | 'local_invalid' | 'domain_invalid';
export type NormalizedEmail =
  | { ok: true; email: string; local: string; domain: string }
  | { ok: false; reason: EmailRejection };

const MAX_EMAIL = 254;
const MAX_LOCAL = 64;
const MAX_DOMAIN = 253;
/** Bound the work done on hostile input before any parsing. */
const MAX_INPUT = 1024;

const ATOM = "[a-z0-9!#$%&'*+/=?^_`{|}~-]+";
const LOCAL = new RegExp(`^${ATOM}(?:\\.${ATOM})*$`);
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const TLD = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
/** Characters that would make the URL parser read something other than a host. */
const NOT_A_HOST = /[\s/\\?#@:%[\]]/;

const fail = (reason: EmailRejection): NormalizedEmail => ({ ok: false, reason });

export function normalizeEmail(raw: string): NormalizedEmail {
  if (raw.length > MAX_INPUT) return fail('too_long');
  const s = raw.trim().normalize('NFC').toLowerCase().normalize('NFC');
  if (s === '') return fail('empty');
  const at = s.indexOf('@');
  if (at < 0 || at !== s.lastIndexOf('@')) return fail('not_one_at');
  const local = s.slice(0, at);
  if (local.length > MAX_LOCAL || !LOCAL.test(local)) return fail('local_invalid');
  const domain = asciiDomain(s.slice(at + 1));
  if (domain === null) return fail('domain_invalid');
  const email = `${local}@${domain}`;
  if (email.length > MAX_EMAIL) return fail('too_long');
  return { ok: true, email, local, domain };
}

/** A-label form of a public domain name, or null. IP literals and single labels are rejected. */
function asciiDomain(input: string): string | null {
  if (input === '' || input.endsWith('.') || NOT_A_HOST.test(input)) return null;
  let host: string;
  try {
    host = new URL(`http://${input}/`).hostname;
  } catch {
    return null;
  }
  if (host.length > MAX_DOMAIN) return null;
  const labels = host.split('.');
  const tld = labels[labels.length - 1] ?? '';
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l)) || !TLD.test(tld)) return null;
  return host;
}
