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

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, (info) => {
  console.log('API listening on http://localhost:' + info.port);
});
