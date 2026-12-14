import type { BookingMockCopy } from '@/content/types';

/**
 * A static mockup of the illustrative booking app (always light, like a screenshot). Described
 * by one label for assistive technology; the inner layout is presentational.
 */
export function BookingMock({
  copy,
  days,
  label,
  accent,
}: {
  copy: BookingMockCopy;
  days: { day: string; date: string }[];
  label: string;
  accent: boolean;
}) {
  return (
    <figure className="gs-app m-0" aria-label={label}>
      <div className="gs-app-top">
        <b>{copy.appTitle}</b>
        <span className="gs-app-av">
          {accent ? <i aria-hidden="true">{copy.account.slice(0, 2).toUpperCase()}</i> : null}
          {copy.account}
        </span>
      </div>
      <div className="gs-app-body">
        <div>
          <p className="gs-app-h">{copy.dayLabel}</p>
          <div className="gs-days">
            {days.map((d, n) => (
              <span key={d.day} className={n === 1 ? 'gs-day sel' : 'gs-day'}>
                {d.day}
                <small>{d.date}</small>
              </span>
            ))}
          </div>
        </div>
        <div>
          <p className="gs-app-h">{copy.timeLabel}</p>
          <div className="gs-slots">
            {copy.slots.map((s) => (
              <span key={s.time} className={`gs-slot ${s.state}`}>
                {s.time}
              </span>
            ))}
          </div>
        </div>
        {copy.status.tone === 'good' ? (
          <p className="gs-confirm">
            <span aria-hidden="true">✓</span>
            <span>{copy.status.text}</span>
          </p>
        ) : null}
        <span className={accent ? 'gs-cta acc' : 'gs-cta'}>{copy.cta}</span>
        {copy.status.tone === 'warn' ? <p className="gs-warn">{copy.status.text}</p> : null}
        {copy.extra ? <p className="gs-policy">{copy.extra}</p> : null}
      </div>
    </figure>
  );
}
