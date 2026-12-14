'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { rovingKeyDown } from './roving-keys';

export interface TabItem {
  label: string;
  /** Server-rendered panel content. */
  panel: ReactNode;
}

/**
 * Pill tabs (WAI-ARIA tabs pattern): one tab in the tab order, arrow keys move between tabs and
 * follow the reading direction, Home/End jump to the ends. Panels are rendered on the server;
 * this island only switches which one is shown.
 */
export function Tabs({ label, items }: { label: string; items: TabItem[] }) {
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();
  const onKeyDown = rovingKeyDown(selected, items.length, setSelected, tabs.current);
  return (
    <>
      <div
        role="tablist"
        aria-label={label}
        className="mt-10 mb-7 grid w-full auto-cols-fr grid-flow-col gap-1 rounded-full border border-line bg-card p-[5px] min-[561px]:inline-grid min-[561px]:w-auto min-[561px]:auto-cols-auto"
      >
        {items.map((item, n) => (
          <button
            key={item.label}
            ref={(el) => {
              tabs.current[n] = el;
            }}
            type="button"
            role="tab"
            id={`${base}-t${n}`}
            aria-controls={`${base}-p${n}`}
            aria-selected={n === selected}
            tabIndex={n === selected ? 0 : -1}
            onClick={() => setSelected(n)}
            onKeyDown={onKeyDown}
            className="min-h-11 cursor-pointer rounded-full border-0 bg-transparent px-2 text-[13px]/[1.2] text-ink2 min-[561px]:px-5 min-[561px]:text-[14.5px] transition-colors duration-200 hover:text-ink aria-selected:bg-ink aria-selected:text-bg"
          >
            {item.label}
          </button>
        ))}
      </div>
      {items.map((item, n) => (
        <div
          key={item.label}
          role="tabpanel"
          id={`${base}-p${n}`}
          aria-labelledby={`${base}-t${n}`}
          hidden={n !== selected}
          tabIndex={0}
          className="gs-fade rounded-card focus-visible:outline-offset-4"
        >
          {item.panel}
        </div>
      ))}
    </>
  );
}
