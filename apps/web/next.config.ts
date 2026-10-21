import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: [
    '@go-ship/schemas',
    '@go-ship/services',
    '@go-ship/core',
    '@go-ship/ai',
    '@go-ship/db',
    '@go-ship/content',
  ],
  serverExternalPackages: ['@anthropic-ai/sdk'],
};
export default config;
