import { Wrap } from '@/components/ui/section';
import type { ToolsCopy } from '@/content/types';

/** Tool names (not logos, until owner decision D-M6) plus the non-affiliation note. */
export function ToolCompatibility({ copy }: { copy: ToolsCopy }) {
  return (
    <Wrap className="relative z-[2] border-t border-line pb-14 pt-7 text-center">
      <p className="text-[15px] text-ink2">{copy.intro}</p>
      <ul
        aria-label={copy.listLabel}
        className="m-0 mt-5 flex list-none flex-wrap items-center justify-center gap-x-[clamp(24px,4vw,48px)] gap-y-3 p-0"
      >
        {copy.names.map((name) => (
          <li key={name} className="text-[19px] font-semibold tracking-[-0.02em] text-ink">
            {name}
          </li>
        ))}
      </ul>
      <p className="mt-[18px] text-[13px] text-ink3">{copy.note}</p>
    </Wrap>
  );
}
