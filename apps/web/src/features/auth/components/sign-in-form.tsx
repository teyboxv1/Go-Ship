'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, inputClass } from '@/components/ui/field';
import { LogoMark } from '@/components/ui/icons';
import { useI18n } from '@/lib/i18n/language-provider';
import { useSignIn } from '../hooks/use-sign-in';

export function SignInForm() {
  const { t } = useI18n();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const f = useSignIn(() => {
    router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
    router.refresh();
  });
  return (
    <div className="mx-auto max-w-sm px-4 pt-[14vh]">
      <div className="mb-6 text-center">
        <div
          aria-hidden
          className="mx-auto mb-5 flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-raised text-ink"
        >
          <LogoMark className="h-5 w-5" />
        </div>
        <h1 className="font-semibold tracking-tight text-xl text-ink">{t.signInTitle}</h1>
        <p className="mt-2 text-sm text-ink-faint">{t.signInBody}</p>
      </div>
      <Card>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void f.submit();
          }}
          noValidate
        >
          <Field label={t.email} htmlFor="email">
            <input
              id="email"
              type="email"
              autoComplete="email"
              dir="ltr"
              className={inputClass}
              value={f.email}
              onChange={(e) => f.setEmail(e.target.value)}
            />
          </Field>
          <Field label={t.name} htmlFor="name">
            <input
              id="name"
              autoComplete="name"
              dir="auto"
              className={inputClass}
              value={f.name}
              onChange={(e) => f.setName(e.target.value)}
            />
          </Field>
          {f.error && (
            <p role="alert" className="text-sm text-danger">
              {f.error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={f.busy}>
            {t.continue}
          </Button>
        </form>
      </Card>
    </div>
  );
}
