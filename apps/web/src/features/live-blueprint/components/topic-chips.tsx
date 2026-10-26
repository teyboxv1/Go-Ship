'use client';
import { CRITICAL_TOPICS, type TopicMap, type TopicStatus } from '@go-ship/schemas';
import { blueprintDictionary } from '@/lib/i18n/blueprint-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';

const tone: Record<TopicStatus, string> = {
  covered: 'bg-emerald-500/10 text-emerald-400 ring-emerald-500/25',
  partial: 'bg-amber-500/10 text-amber-300 ring-amber-500/25',
  missing: 'bg-hover text-ink-faint ring-line',
  conflicting: 'bg-red-500/10 text-red-400 ring-red-500/25',
};
const mark: Record<TopicStatus, string> = {
  covered: '✓',
  partial: '◐',
  missing: '○',
  conflicting: '!',
};

/** The five critical topics with their coverage status (FR-01/02). */
export function TopicChips({ topics }: { topics: TopicMap }) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  const done = CRITICAL_TOPICS.filter((t) => topics[t].status === 'covered').length;
  return (
    <div className="space-y-2">
      <div
        className="h-1 overflow-hidden rounded-full bg-hover"
        role="progressbar"
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={5}
      >
        <div
          className="h-full rounded-full bg-brand transition-all duration-500"
          style={{ width: `${(done / 5) * 100}%` }}
        />
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {CRITICAL_TOPICS.map((t) => {
          const s = topics[t].status;
          return (
            <li
              key={t}
              title={d.topicStatus[s]}
              className={`rounded-md px-1.5 py-0.5 text-[11px] ring-1 ${tone[s]}`}
            >
              <span aria-hidden className="me-1">
                {mark[s]}
              </span>
              {d.topics[t]}
              <span className="sr-only"> — {d.topicStatus[s]}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
