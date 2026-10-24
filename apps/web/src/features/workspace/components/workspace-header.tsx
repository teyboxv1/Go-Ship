'use client';
import type { ProjectStatus } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PanelIcon } from '@/components/ui/icons';
import { useI18n } from '@/lib/i18n/language-provider';
import type { View } from '../hooks/use-workspace';

export interface WorkspaceHeaderProps {
  name: string;
  status: ProjectStatus;
  view: View;
  grillStarted: boolean;
  /** Show "Continue to Tech Stack" (core ready, user may proceed any time — FR-13). */
  canContinue: boolean;
  hasChanges: boolean;
  busy: boolean;
  onView: (v: View) => void;
  onContinue: () => void;
  onShowBlueprint: () => void;
}

/** Project title, status, Idea / Grill Up tabs, Continue to Tech Stack, mobile Blueprint button. */
export function WorkspaceHeader(p: WorkspaceHeaderProps) {
  const { t } = useI18n();
  const inGrill = p.view === 'grill';
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5 sm:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <h1 dir="auto" className="truncate font-serif text-xl text-ink">
          {p.name}
        </h1>
        <Badge tone="brand">{t.status[p.status]}</Badge>
      </div>
      <div className="flex items-center gap-2">
        {inGrill && p.canContinue && (
          <Button size="sm" disabled={p.busy} onClick={p.onContinue}>
            {t.continueTech} →
          </Button>
        )}
        {p.grillStarted && (
          <div role="tablist" className="inline-flex rounded-xl bg-hover p-0.5 text-[13px]">
            {(['idea', 'grill'] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={p.view === v}
                onClick={() => p.onView(v)}
                className={`h-7 rounded-[10px] px-3 transition-all ${p.view === v ? 'bg-white text-ink shadow-sm' : 'text-ink-faint hover:text-ink-soft'}`}
              >
                {v === 'idea' ? t.tabIdea : t.tabGrill}
              </button>
            ))}
          </div>
        )}
        {inGrill && (
          <Button variant="secondary" size="sm" className="md:hidden" onClick={p.onShowBlueprint}>
            <PanelIcon /> {t.summary}
            {p.hasChanges && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
          </Button>
        )}
      </div>
    </header>
  );
}
