'use client';

import { useEffect, useState } from 'react';
import { MoonIcon, SunIcon } from '@/components/ui/icons';
import { THEME_STORAGE_KEY } from './theme-script';

type Theme = 'light' | 'dark';

const currentTheme = (): Theme => {
  const pinned = document.documentElement.dataset.theme;
  if (pinned === 'light' || pinned === 'dark') return pinned;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

/**
 * Switches between light and dark and remembers the choice. Until it mounts it shows a neutral
 * label, so server and client markup match (the real theme is only known in the browser).
 */
export function ThemeToggle({
  labels,
}: {
  labels: { toLight: string; toDark: string; fallback: string };
}) {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => setTheme(currentTheme()), []);

  const toggle = () => {
    const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage can be blocked (private mode); the theme still applies for this visit.
    }
    setTheme(next);
  };

  const label =
    theme === null ? labels.fallback : theme === 'dark' ? labels.toLight : labels.toDark;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="inline-grid size-11 cursor-pointer place-items-center rounded-full border border-line bg-transparent text-ink2 transition-colors hover:border-ink2 hover:text-ink"
    >
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
