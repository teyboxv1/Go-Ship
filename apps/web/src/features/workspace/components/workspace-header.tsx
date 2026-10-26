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
  /** Show "Continue to Tech Stack" (core ready, user may proceed any time — FR-13). */
  canContinue: boolean;
  hasChanges: boolean;
  busy: boolean;
  onContinue: () => void;
  onShowBlueprint: () => void;
}

/** Project title (phones; the step bar shows it on wider screens), status, Continue, mobile summary button. */
export function WorkspaceHeader(p: WorkspaceHeaderProps) {
  const { t } = useI18n();
  const inGrill = p.view === 'grill';
  return (
    <header
      className={`flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5 sm:px-6 ${inGrill && p.canContinue ? '' : 'md:hidden'}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <h1 dir="auto" className="truncate font-semibold tracking-tight text-lg text-ink md:hidden">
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
        {inGrill && (
          <Button variant="secondary" size="sm" className="md:hidden" onClick={p.onShowBlueprint}>
            <PanelIcon /> {t.summary}
            {p.hasChanges && <span className="h-1.5 w-1.5 rounded-full bg-brand" />}
          </Button>
        )}
      </div>
    </header>
  );
}
