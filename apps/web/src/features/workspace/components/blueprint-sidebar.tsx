'use client';
import type { Blueprint, Completeness, CoverageSection, CoverageState } from '@go-ship/schemas';
import { Progress } from '@/components/ui/progress';
import { BlueprintPanel } from '@/features/blueprint';
import { useI18n } from '@/lib/i18n/language-provider';
import { COVERAGE_LABELS } from '../labels';

export interface BlueprintSidebarProps {
  blueprint: Blueprint | null;
  completeness: Completeness | null;
  coverage: CoverageState | null;
  highlight: Set<string>;
  onClose?: () => void;
}

/** Continuously updated Project Summary shown next to the Grill Up conversation. */
export function BlueprintSidebar({
  blueprint,
  completeness,
  coverage,
  highlight,
  onClose,
}: BlueprintSidebarProps) {
  const { t, lang } = useI18n();
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div>
          <h2 className="font-serif text-lg text-ink">{t.summary}</h2>
          <p className="text-xs text-ink-faint">
            {t.summaryHint}
            {blueprint ? ` · v${blueprint.version}` : ''}
          </p>
        </div>
        {onClose && (
          <button
            className="rounded-lg px-2 py-1 text-sm text-ink-faint hover:bg-hover"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        )}
      </div>
      <div className="thin-scroll flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {!blueprint ? (
          <div className="space-y-3" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-hover" />
            ))}
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {coverage ? (
                <Progress value={coverage.percent} label={t.coverage} />
              ) : (
                completeness && <Progress value={completeness.overall} label={t.coverage} />
              )}
              {coverage && (
                <ul className="flex flex-wrap gap-1.5">
                  {Object.entries(coverage.sections)
                    .filter(([, s]) => s.required > 0)
                    .map(([k, s]) => (
                      <li
                        key={k}
                        className={`rounded-full px-2 py-0.5 text-[11px] ${s.sufficient ? 'bg-emerald-50 text-emerald-700' : 'bg-hover text-ink-faint'}`}
                      >
                        {s.sufficient ? '✓ ' : ''}
                        {COVERAGE_LABELS[lang][k as CoverageSection] ?? k}
                      </li>
                    ))}
                </ul>
              )}
            </div>
            <BlueprintPanel blueprint={blueprint} highlightIds={highlight} />
          </>
        )}
      </div>
    </div>
  );
}
