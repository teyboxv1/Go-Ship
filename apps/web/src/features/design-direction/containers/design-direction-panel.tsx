'use client';
import { ErrorState, Loading } from '@/components/ui/state';
import { designDictionary } from '@/lib/i18n/design-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { DesignCustomize } from '../components/design-customize';
import { DesignOptionCard } from '../components/design-option-card';
import { useDesignDirection } from '../hooks/use-design-direction';

/** Design Direction: three design options after the Tech Stack, before the prompt. */
export function DesignDirectionPanel({
  projectId,
  onChanged,
}: {
  projectId: string;
  onChanged?: () => void;
}) {
  const { lang } = useI18n();
  const d = designDictionary[lang];
  const g = useDesignDirection(projectId, onChanged);
  const busy = g.busy !== null;
  const current = g.current;
  const chosenId = current?.confirmed ? current.id : null;
  return (
    <section className="space-y-4" aria-labelledby="design-direction-title">
      <div>
        <h1 id="design-direction-title" className="font-semibold tracking-tight text-xl text-ink">
          {d.title}
        </h1>
        <p className="text-sm text-ink-soft">{d.intro}</p>
      </div>
      {g.error && (
        <ErrorState
          message={g.error}
          action={
            <button className="underline" onClick={() => void g.retry()}>
              OK
            </button>
          }
        />
      )}
      {g.busy === 'loading' && g.options.length === 0 && <Loading />}
      {g.options.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-3">
          {g.options.map((o) => (
            <DesignOptionCard
              key={o.id}
              option={chosenId === o.id && current ? { ...o, ...current } : o}
              chosen={chosenId === o.id}
              busy={busy}
              onChoose={() => void g.choose(o.id)}
            />
          ))}
        </ul>
      )}
      {current && !current.confirmed && (
        <p className="text-xs text-ink-faint">{d.recommendedDefault}</p>
      )}
      {current?.confirmed && (
        <DesignCustomize
          key={`${JSON.stringify(current.palette)}${current.fonts.heading}${current.fonts.body}`}
          design={current}
          busy={busy}
          onSave={(o) => void g.choose(current.id, o)}
        />
      )}
      <p className="text-[11px] text-ink-faint">{d.credit}</p>
    </section>
  );
}
