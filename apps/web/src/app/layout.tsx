import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from '@/components/ui/icons';
import { AiStatusBanner } from '@/components/layout/ai-status-banner';
import { HeaderMenu } from '@/components/layout/header-menu';
import { LanguageProvider } from '@/lib/i18n/language-provider';
import { currentUser } from '@/server/session';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: 'Go Ship',
  description: 'From idea to a tool-optimized implementation prompt.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = (await cookies()).get('gs_lang')?.value === 'ar' ? 'ar' : 'en';
  const user = await currentUser();
  return (
    <html lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <head>
        {/* Fonts are loaded here (not bundled) so builds work offline; text falls back to system fonts. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap"
        />
      </head>
      <body className="min-h-dvh antialiased">
        <LanguageProvider initial={lang}>
          <header className="sticky top-0 z-30 h-12 border-b border-line bg-canvas/80 backdrop-blur-md">
            <nav className="flex h-full items-center justify-between px-4 sm:px-6">
              <Link
                href="/"
                className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-ink text-canvas">
                  <LogoMark className="h-4 w-4" />
                </span>
                Go Ship
              </Link>
              <HeaderMenu user={user} />
            </nav>
          </header>
          <AiStatusBanner />
          <main>{children}</main>
        </LanguageProvider>
      </body>
    </html>
  );
}
