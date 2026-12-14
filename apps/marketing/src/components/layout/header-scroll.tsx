'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Sticky header shell. Adds data-scrolled once the page moves, which turns on the blurred
 * background (styling lives in the className, keyed on the attribute).
 */
export function HeaderScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => el.toggleAttribute('data-scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <header
      ref={ref}
      className="sticky top-0 z-50 border-b border-transparent transition-[background,border-color] duration-300 data-[scrolled]:border-line data-[scrolled]:bg-bg/85 data-[scrolled]:backdrop-blur-md"
    >
      {children}
    </header>
  );
}
