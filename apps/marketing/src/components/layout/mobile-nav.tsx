'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { MenuIcon } from '@/components/ui/icons';
import type { NavItem } from '@/content/types';

/**
 * Section menu for narrow screens (disclosure pattern). Escape closes it and returns focus to the
 * button; choosing a link, clicking outside or widening the window closes it too.
 */
export function MobileNav({
  items,
  cta,
  labels,
}: {
  items: NavItem[];
  cta: NavItem;
  labels: { navLabel: string; open: string; close: string };
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const wide = window.matchMedia('(min-width: 821px)');
    const onWide = () => wide.matches && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    wide.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
      wide.removeEventListener('change', onWide);
    };
  }, [open]);

  const label = open ? labels.close : labels.open;
  return (
    <div ref={root} className="min-[821px]:hidden">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={label}
        title={label}
        onClick={() => setOpen((v) => !v)}
        className="inline-grid size-11 cursor-pointer place-items-center rounded-full border border-line bg-transparent text-ink2 transition-colors hover:border-ink2 hover:text-ink"
      >
        <MenuIcon />
      </button>
      <nav
        id={panelId}
        aria-label={labels.navLabel}
        hidden={!open}
        className="gs-fade absolute inset-x-0 top-full border-b border-line bg-bg px-[clamp(18px,4vw,40px)] pt-2 pb-5 shadow-card"
      >
        <ul className="m-0 grid list-none p-0">
          {items.map((item) => (
            <li key={item.href} className="border-b border-line last:border-b-0">
              <a
                href={item.href}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center text-[17px] text-ink no-underline"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
        <a
          href={cta.href}
          onClick={() => setOpen(false)}
          className={`${buttonClasses('primary', 'md')} mt-4 w-full min-[521px]:hidden`}
        >
          {cta.label}
        </a>
      </nav>
    </div>
  );
}
