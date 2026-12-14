import type { Metadata } from 'next';
import { Inter, Newsreader } from 'next/font/google';
import type { ReactNode } from 'react';
import { ThemeScript } from '@/components/layout/theme-script';
import { homeCopy } from '@/content/en/home';
import { dirFor } from '@/lib/locale';
import { siteConfig } from '@/lib/site-config';
import '@/styles/globals.css';

// Self-hosted at build time by next/font: no request to Google from visitors' browsers.
const newsreader = Newsreader({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-newsreader',
  display: 'swap',
});
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: siteConfig.siteUrl,
  title: siteConfig.brandName,
  description: homeCopy(siteConfig.brandName).hero.lead,
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const locale = 'en';
  return (
    // data-theme is set before hydration by ThemeScript, so React must not warn about it.
    <html
      lang={locale}
      dir={dirFor(locale)}
      className={`${newsreader.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
      </head>
      <body>{children}</body>
    </html>
  );
}
