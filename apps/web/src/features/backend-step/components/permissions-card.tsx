'use client';
import { useState } from 'react';
import type {
  OperationChange as SchemaChange,
  BackendDecisionsView,
  PermissionDecisionInput,
  PermissionDecisionView,
  PermissionState,
} from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fill } from '../permission-text';
import { PermissionItem, type Decide, type Preview } from './permission-item';

export interface OperationChange {
  operation: string;
  before: string;
  after: string;
}

const TABS: PermissionState[] = ['needs-decision', 'confirmed', 'denied', 'unsupported'];
const KEY = {
  'needs-decision': 'needsDecision',
  confirmed: 'confirmed',
  denied: 'denied',
  unsupported: 'unsupported',
} as const;

const ref = (d: PermissionDecisionView) => ({
  grant: d.grant,
  semantics: d.semantics,
  context: d.context,
});

/** C2-E: the permission review of the backend step, grouped by table (presentational). */
export function PermissionsCard({
  view,
  t,
  busy,
  changes,
  onSubmit,
  onPreview,
}: {
  view: BackendDecisionsView;
  t: Record<string, string>;
  busy: boolean;
  changes: OperationChange[];
  onSubmit: (decisions: PermissionDecisionInput[]) => void;
  onPreview: (decisions: PermissionDecisionInput[]) => Promise<SchemaChange[] | null>;
}) {
  const [tab, setTab] = useState<PermissionState>(
    view.counts['needs-decision'] ? 'needs-decision' : 'confirmed',
  );
  const shown = view.decisions.filter((d) => d.state === tab);
  const groups = [...new Set(shown.map((d) => d.entity))];
  const decide =
    (d: PermissionDecisionView): Decide =>
    (x) =>
      onSubmit([{ ...ref(d), ...x }]);
  const preview =
    (d: PermissionDecisionView): Preview =>
    (x) =>
      onPreview([{ ...ref(d), ...x }]);
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <div>
        <h2 className="font-semibold text-ink">{t.title}</h2>
        <p className="text-sm text-ink-soft">{t.intro}</p>
      </div>
      {changes.length > 0 && (
        <div role="status" className="rounded-lg border border-brand/30 bg-brand-soft p-3 text-sm">
          <p className="font-medium text-ink">{t.after}</p>
          <ul className="list-disc ps-5 text-ink-soft">
            {changes.map((c) => (
              <li key={c.operation}>
                <span dir="ltr">{c.operation}</span>: {t[`op_${c.before}`]} → {t[`op_${c.after}`]}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div role="tablist" className="flex flex-wrap gap-2">
        {TABS.map((s) => (
          <Button
            key={s}
            role="tab"
            aria-selected={tab === s}
            size="sm"
            variant={tab === s ? 'primary' : 'secondary'}
            onClick={() => setTab(s)}
          >
            {t[KEY[s]]} ({view.counts[s] ?? 0})
          </Button>
        ))}
      </div>
      {!shown.length && <p className="text-sm text-ink-soft">{t.none}</p>}
      {groups.map((entity) => {
        const items = shown.filter((d) => d.entity === entity);
        const quick = items.filter(
          (d) => d.state === 'needs-decision' && !d.needsAcknowledgement && !d.roleNewlyRequired,
        );
        return (
          <div key={entity} className="space-y-2">
            <h3 className="text-sm font-semibold text-ink" dir="ltr">
              {entity}
            </h3>
            <ul className="space-y-2">
              {items.map((d) => (
                <PermissionItem
                  key={d.grant}
                  d={d}
                  t={t}
                  busy={busy}
                  onDecide={decide(d)}
                  onPreview={preview(d)}
                />
              ))}
            </ul>
            {quick.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => onSubmit(quick.map((d) => ({ ...ref(d), choice: 'confirm' })))}
                >
                  {fill(t.allowGroup!, { n: quick.length })}
                </Button>
                <span className="text-xs text-ink-faint">{t.allowGroupHint}</span>
              </div>
            )}
          </div>
        );
      })}
      {view.roles.length > 0 && (
        <div className="space-y-1 border-t border-line pt-3">
          <h3 className="text-sm font-semibold text-ink">{t.roles}</h3>
          <p className="text-xs text-ink-soft">{t.rolesIntro}</p>
          <ul className="flex flex-wrap gap-1.5">
            {view.roles.map((r) => (
              <Badge key={r.role} tone={r.mode === 'operator' ? 'neutral' : 'danger'}>
                <span dir="ltr">{r.role}</span>
                {r.mode === 'unavailable' && <>&nbsp;· {t.roleUnavailable}</>}
              </Badge>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
