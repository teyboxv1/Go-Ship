import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createDb } from './db/client';

/** Starts the API server (React + Vite apps). Next.js apps mount the same app in a route handler. */
const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(name + ' is not set (see .env.example)');
  return v;
};

const { app } = createApp({
  db: createDb(),
  secret: env('BETTER_AUTH_SECRET'),
  baseURL: env('APP_URL'),
  trustedOrigins: (process.env.TRUSTED_ORIGINS ?? env('APP_URL')).split(','),
});

// On your computer only this machine may connect; a host or container sets HOST=0.0.0.0.
const hostname =
  process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787), hostname }, (info) => {
  console.log('API listening on http://' + hostname + ':' + info.port);
});
