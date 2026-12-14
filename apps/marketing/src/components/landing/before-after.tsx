import type { BookingMockCopy, HowItWorksCopy } from '@/content/types';
import { BookingMock } from './booking-mock';

function Column({
  copy,
  days,
  coveredLabel,
  accent,
}: {
  copy: BookingMockCopy;
  days: HowItWorksCopy['compare']['days'];
  coveredLabel: string;
  accent: boolean;
}) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className={`text-2xl ${accent ? 'text-acc-ink' : ''}`}>{copy.heading}</h3>
        <span className="text-[13px] text-ink3">{copy.caption}</span>
      </div>
      <BookingMock
        copy={copy}
        days={days}
        label={`${copy.heading}: ${copy.caption}`}
        accent={accent}
      />
      <ul
        aria-label={`${coveredLabel}: ${copy.heading}`}
        className="m-0 mt-3.5 flex list-none flex-wrap gap-1.5 p-0"
      >
        {copy.covered.map((c) => (
          <li
            key={c.label}
            className={
              c.done
                ? 'rounded-full bg-good-soft px-2.5 py-1 text-[12.5px] text-good'
                : 'rounded-full border border-dashed border-line px-2.5 py-1 text-[12.5px] text-ink3'
            }
          >
            {c.done ? <span aria-hidden="true">✓ </span> : null}
            {c.label}
            <span className="sr-only">{c.done ? ' (covered)' : ' (missing)'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Compare the results": the same idea built from a direct prompt and from a plan (mockups). */
export function BeforeAfter({ copy }: { copy: HowItWorksCopy['compare'] }) {
  return (
    <div>
      <p className="m-0 mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3 text-[14.5px]">
        <b className="text-[12.5px] font-semibold text-ink3">{copy.ideaLabel}</b>
        <q className="font-serif text-lg italic">{copy.idea}</q>
      </p>
      <div className="grid gap-5 min-[861px]:grid-cols-2">
        <Column
          copy={copy.direct}
          days={copy.days}
          coveredLabel={copy.coveredLabel}
          accent={false}
        />
        <Column copy={copy.goShip} days={copy.days} coveredLabel={copy.coveredLabel} accent />
      </div>
      <p className="mt-6 max-w-[70ch] text-sm text-ink3">{copy.note}</p>
    </div>
  );
}
