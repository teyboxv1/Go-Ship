import { describe, expect, it } from 'vitest';
import { fileKind, looksLike } from './extract-file';
import { htmlToText } from './html-to-text';
import { assertPublicUrl, isPrivateAddress } from './url-guard';

describe('URL safety (SSRF)', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    '::ffff:127.0.0.1',
  ])('blocks %s', (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it('allows public addresses', () => expect(isPrivateAddress('93.184.216.34')).toBe(false));
  it.each([
    'http://localhost/x',
    'http://127.0.0.1:3000',
    'file:///etc/passwd',
    'ftp://example.com',
    'http://user:pw@example.com',
    'http://[::1]/',
  ])('rejects %s', async (url) => expect(assertPublicUrl(url)).rejects.toThrow());
});

describe('htmlToText', () => {
  it('keeps title, headings and list text; drops scripts and styles', () => {
    const { title, text } = htmlToText(
      '<html><head><title>Bean &amp; Co</title><style>.x{}</style></head><body><script>alert(1)</script><h1>Menu</h1><ul><li>Latte</li><li>Mocha</li></ul></body></html>',
    );
    expect(title).toBe('Bean & Co');
    expect(text).toContain('## Menu');
    expect(text).toContain('- Latte');
    expect(text).not.toContain('alert');
  });
});

describe('file type checks', () => {
  it('resolves kinds by MIME or extension and rejects others', () => {
    expect(fileKind('a.md', 'application/octet-stream')).toBe('text');
    expect(fileKind('a.pdf', '')).toBe('pdf');
    expect(fileKind('a.exe', 'application/x-msdownload')).toBeNull();
  });
  it('checks magic bytes', () => {
    expect(looksLike('pdf', new TextEncoder().encode('%PDF-1.7'))).toBe(true);
    expect(looksLike('image', new TextEncoder().encode('not an image'))).toBe(false);
  });
});
