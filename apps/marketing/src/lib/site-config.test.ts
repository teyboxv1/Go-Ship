import { describe, expect, it } from 'vitest';
import { readSiteConfig } from './site-config';

describe('readSiteConfig', () => {
  it('uses safe local defaults when env is empty', () => {
    const c = readSiteConfig({});
    expect(c.brandName).toBe('Go Ship');
    expect(c.siteUrl.origin).toBe('http://localhost:3001');
  });

  it('takes brand and URL from env, so a rename needs no code change', () => {
    const c = readSiteConfig({ brandName: '  Other Name ', siteUrl: 'https://example.test' });
    expect(c.brandName).toBe('Other Name');
    expect(c.siteUrl.origin).toBe('https://example.test');
  });

  it('treats blank values as unset', () => {
    expect(readSiteConfig({ brandName: '   ', siteUrl: '' }).brandName).toBe('Go Ship');
  });

  it('rejects non-http URLs and malformed URLs', () => {
    expect(() => readSiteConfig({ siteUrl: 'javascript:alert(1)' })).toThrow();
    expect(() => readSiteConfig({ siteUrl: 'not a url' })).toThrow();
  });
});
