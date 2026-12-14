import { WaitlistEmailInputSchema } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { normalizeEmail } from './normalize-email';

const key = (raw: string) => {
  const r = normalizeEmail(raw);
  if (!r.ok) throw new Error(`rejected ${raw}: ${r.reason}`);
  return r.email;
};

describe('normalizeEmail', () => {
  it.each([
    ['ana@example.com', 'ana@example.com'],
    ['  Ana@Example.COM\t\n', 'ana@example.com'],
    ['ANA.SMITH@EXAMPLE.CO.UK', 'ana.smith@example.co.uk'],
    // Provider-specific folding is not applied.
    ['John.Doe+Launch@Gmail.com', 'john.doe+launch@gmail.com'],
    ['j.o.h.n@googlemail.com', 'j.o.h.n@googlemail.com'],
    ["o'neil_x-y=z@sub.example.org", "o'neil_x-y=z@sub.example.org"],
  ])('%j → %j', (raw, expected) => {
    expect(key(raw)).toBe(expected);
  });

  it('keeps Gmail dot and plus variants as different keys', () => {
    expect(new Set(['ana@gmail.com', 'a.na@gmail.com', 'ana+x@gmail.com'].map(key)).size).toBe(3);
  });

  it('stores an internationalised domain in its ASCII form, so both spellings are one key', () => {
    expect(key('ana@bücher.de')).toBe('ana@xn--bcher-kva.de');
    expect(key('ana@XN--BCHER-KVA.DE')).toBe('ana@xn--bcher-kva.de');
    expect(key('ana@مثال.السعودية')).toBe(key('ana@xn--mgbh0fb.xn--mgberp4a5d4ar'));
  });

  it('treats composed and decomposed Unicode (NFC) as the same domain', () => {
    expect(key('ana@café.fr')).toBe(key('ana@café.fr'));
  });

  it('maps full-width domain letters the way browsers do (UTS #46)', () => {
    expect(key('ana@ｅｘａｍｐｌｅ.com')).toBe('ana@example.com');
  });

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['ana.example.com', 'not_one_at'],
    ['a@b@example.com', 'not_one_at'],
    ['ana＠example.com', 'not_one_at'],
    ['@example.com', 'local_invalid'],
    ['.ana@example.com', 'local_invalid'],
    ['ana.@example.com', 'local_invalid'],
    ['an..a@example.com', 'local_invalid'],
    ['"ana"@example.com', 'local_invalid'],
    ['ana smith@example.com', 'local_invalid'],
    ['anä@example.com', 'local_invalid'],
    [`${'a'.repeat(65)}@example.com`, 'local_invalid'],
    ['ana@', 'domain_invalid'],
    ['ana@localhost', 'domain_invalid'],
    ['ana@example.com.', 'domain_invalid'],
    ['ana@exa_mple.com', 'domain_invalid'],
    ['ana@-example.com', 'domain_invalid'],
    ['ana@example..com', 'domain_invalid'],
    ['ana@127.0.0.1', 'domain_invalid'],
    ['ana@0x7f.1', 'domain_invalid'],
    ['ana@[127.0.0.1]', 'domain_invalid'],
    ['ana@example.com:25', 'domain_invalid'],
    ['ana@example.com/path', 'domain_invalid'],
    ['ana@exam%70le.com', 'domain_invalid'],
    ['ana@xn--zz.com', 'domain_invalid'],
    [`ana@${'a'.repeat(64)}.com`, 'domain_invalid'],
    [
      `${'a'.repeat(64)}@${Array.from({ length: 4 }, () => 'b'.repeat(60)).join('.')}.com`,
      'too_long',
    ],
    ['a'.repeat(2000), 'too_long'],
  ])('rejects %j (%s)', (raw, reason) => {
    expect(normalizeEmail(raw)).toEqual({ ok: false, reason });
  });

  it('is idempotent and deterministic', () => {
    const inputs = [
      ' Ana@Example.COM ',
      'John.Doe+x@GMAIL.com',
      'ana@bücher.de',
      'ana@café.fr',
      'ana@ｅｘａｍｐｌｅ.com',
      'ana@مثال.السعودية',
      'İstanbul@example.com'.replace('İ', 'i'),
    ];
    for (const raw of inputs) {
      const once = key(raw);
      expect(key(once)).toBe(once);
      expect(key(raw)).toBe(once);
    }
  });

  it('never accepts an address the boundary schema rejects', () => {
    const accepted = [
      'ana@example.com',
      '  Ana@Example.COM ',
      'john.doe+x@gmail.com',
      'ana@bücher.de',
      'ana@ｅｘａｍｐｌｅ.com',
      `${'a'.repeat(64)}@example.com`,
    ];
    for (const raw of accepted) {
      expect(normalizeEmail(raw).ok).toBe(true);
      expect(WaitlistEmailInputSchema.safeParse(raw).success).toBe(true);
    }
  });
});
