import type { CoverageSection, CoverageState } from '@go-ship/schemas';
import { Progress } from '@/components/ui/progress';
import { COVERAGE_LABELS } from '../sections';

export function CoverageCard({ coverage }: { coverage: CoverageState }) {
  return (
    <div className="space-y-3">
      <Progress value={coverage.percent} label="Requirements coverage" />
      <ul className="flex flex-wrap gap-1.5">
        {Object.entries(coverage.sections).map(([key, s]) => (
          <li
            key={key}
            className={`rounded-full px-2 py-0.5 text-[11px] ${s.sufficient ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-muted'}`}
          >
            {s.sufficient ? '✓ ' : ''}
            {COVERAGE_LABELS[key as CoverageSection] ?? key}
          </li>
        ))}
      </ul>
    </div>
  );
}
