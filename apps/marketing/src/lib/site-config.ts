/**
 * Brand and public URLs come from env only, so a rename or domain change needs no code change.
 * NEXT_PUBLIC_* values are inlined at build time; never put a secret here.
 */
export interface SiteConfig {
  brandName: string;
  siteUrl: URL;
}

export interface RawSiteConfig {
  brandName?: string | undefined;
  siteUrl?: string | undefined;
}

const DEFAULT_BRAND = 'Go Ship';
const DEFAULT_SITE_URL = 'http://localhost:3001';

export function readSiteConfig(raw: RawSiteConfig): SiteConfig {
  const brandName = raw.brandName?.trim() || DEFAULT_BRAND;
  const siteUrl = new URL(raw.siteUrl?.trim() || DEFAULT_SITE_URL);
  if (siteUrl.protocol !== 'https:' && siteUrl.protocol !== 'http:') {
    throw new Error(`NEXT_PUBLIC_SITE_URL must be http(s), got ${siteUrl.protocol}`);
  }
  return { brandName, siteUrl };
}

export const siteConfig: SiteConfig = readSiteConfig({
  brandName: process.env.NEXT_PUBLIC_BRAND_NAME,
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
});
