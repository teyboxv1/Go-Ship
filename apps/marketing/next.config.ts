import type { NextConfig } from 'next';

/*
 * Public marketing site. Default Next output (static pages + Node route handlers later for the
 * waitlist) — never `output: 'export'`. It must not bundle any Go Ship product code: only
 * @go-ship/schemas (and, from M5, @go-ship/services/waitlist) may be imported.
 *
 * CSP note: App Router injects inline scripts, and a nonce would need middleware + dynamic
 * rendering. Pages stay static, so script-src allows 'unsafe-inline'; everything else is locked.
 */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
  { key: 'X-Frame-Options', value: 'DENY' },
];

const config: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ['@go-ship/schemas'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};
export default config;
