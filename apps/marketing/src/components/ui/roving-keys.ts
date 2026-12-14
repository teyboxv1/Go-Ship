import type { KeyboardEvent } from 'react';

/**
 * Arrow-key navigation for a tab list (WAI-ARIA tabs pattern, automatic activation): returns the
 * index to select for a key, or null when the key is not a navigation key. In a horizontal list
 * the arrows follow the reading direction, so ArrowLeft moves forward in right-to-left pages.
 */
export function nextIndex(
  key: string,
  current: number,
  count: number,
  { vertical = false, rtl = false }: { vertical?: boolean; rtl?: boolean } = {},
): number | null {
  // Left/Right follow the reading direction everywhere (a vertical list becomes a row on narrow
  // screens); Up/Down also work in vertical lists.
  const forward = [rtl ? 'ArrowLeft' : 'ArrowRight', ...(vertical ? ['ArrowDown'] : [])];
  const back = [rtl ? 'ArrowRight' : 'ArrowLeft', ...(vertical ? ['ArrowUp'] : [])];
  if (forward.includes(key)) return (current + 1) % count;
  if (back.includes(key)) return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** Keydown handler for a tab list: selects and focuses the next tab. */
export const rovingKeyDown =
  (
    current: number,
    count: number,
    select: (index: number) => void,
    tabs: (HTMLElement | null)[],
    vertical = false,
  ) =>
  (event: KeyboardEvent<HTMLElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const n = nextIndex(event.key, current, count, { vertical, rtl });
    if (n === null) return;
    event.preventDefault();
    select(n);
    tabs[n]?.focus();
  };
