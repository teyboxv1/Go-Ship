'use client';
import { SignInInputSchema } from '@go-ship/schemas';
import { useState } from 'react';
import { authApi } from '@/lib/api-client/auth';

export function useSignIn(onDone: () => void) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    const parsed = SignInInputSchema.safeParse({ email, name });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check your details');
    setBusy(true);
    setError(null);
    try {
      await authApi.signIn(email, name);
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return { email, setEmail, name, setName, error, busy, submit };
}
