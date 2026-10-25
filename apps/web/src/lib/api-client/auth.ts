import type { User } from '@go-ship/schemas';
import { request } from './http';

export const authApi = {
  signIn: (email: string, name: string) =>
    request<{ user: User }>('/api/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ email, name }),
    }),
  signOut: () => request<{ ok: true }>('/api/auth/signout', { method: 'POST' }),
  health: () => request<{ ai: string; configured: boolean }>('/api/health'),
};
