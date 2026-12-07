'use client';
import { useState } from 'react';
import type { PermissionDecisionInput, PermissionDecisionView } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fill, questionOf, riskText } from '../permission-text';

export type Decide = (d: Omit<PermissionDecisionInput, 'grant' | 'semantics' | 'context'>) => void;

const TONE = {
  'needs-decision': 'warn',
  confirmed: 'success',
  denied: 'neutral',
  unsupported: 'danger',
} as const;
const STATE_KEY = {
  'needs-decision': 'needsDecision',
  confirmed: 'confirmed',
  denied: 'denied',
  unsupported: 'unsupported',
} as const;
const OP_TONE = { granted: 'success', default: 'neutral', held: 'danger' } as const;

/** One permission as a plain question, with the person's choices (C2-E). Presentational. */
export function PermissionItem({
  d,
  t,
  busy,
  onDecide,
}: {
  d: PermissionDecisionView;
  t: Record<string, string>;
  busy: boolean;
  onDecide: Decide;
}) {
  const [ackBroad, setAckBroad] = useState(false);
  const [ackRole, setAckRole] = useState(false);
  const [narrowing, setNarrowing] = useState(false);
  const [keep, setKeep] = useState<string[]>(d.narrowable);
  const open = d.state === 'needs-decision';
  const ready = (!d.needsAcknowledgement || ackBroad) && (!d.roleNewlyRequired || ackRole);
  const toggle = (f: string) =>
    setKeep((k) => (k.includes(f) ? k.filter((x) => x !== f) : [...k, f]));
  const acks = { acknowledgeBroad: ackBroad || undefined, acknowledgeRole: ackRole || undefined };
  return (
    <li className="space-y-2 rounded-lg border border-line bg-canvas/40 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm text-ink">{questionOf(d, t)}</p>
        <Badge tone={TONE[d.state]}>{t[STATE_KEY[d.state]]}</Badge>
      </div>
      {d.operations.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-faint">
          <span>{t.affects}:</span>
          {d.operations.map((o) => (
            <Badge key={o.operation} tone={OP_TONE[o.state]}>
              <span dir="ltr">{o.operation}</span>&nbsp;· {t[`op_${o.state}`]}
            </Badge>
          ))}
        </div>
      )}
      {d.risks.length > 0 && d.state !== 'unsupported' && (
        <ul className="list-disc ps-5 text-xs text-amber-300">
          {d.risks.map((r) => (
            <li key={r}>{riskText(r, t)}</li>
          ))}
        </ul>
      )}
      {d.state === 'unsupported' && (
        <div className="text-xs text-red-300">
          <p className="font-medium">{t.whyUnsupported}</p>
          <ul dir="ltr" className="list-disc ps-5">
            {d.unsupportedReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
      {open && (
        <p className="text-xs text-ink-soft">
          <span className="font-medium">{t.ifDenied}:</span>{' '}
          {d.operations.length ? (
            <>
              {t.ifDeniedOps!.split('{ops}')[0]}
              <span dir="ltr">{d.operations.map((o) => o.operation).join(', ')}</span>
              {t.ifDeniedOps!.split('{ops}')[1]}
            </>
          ) : (
            t.ifDeniedNone
          )}
        </p>
      )}
      {open && d.needsAcknowledgement && (
        <label className="flex gap-2 text-xs text-amber-200">
          <input
            type="checkbox"
            checked={ackBroad}
            onChange={(e) => setAckBroad(e.target.checked)}
          />
          {t.ackBroad}
        </label>
      )}
      {open && d.roleNewlyRequired && (
        <label className="flex gap-2 text-xs text-amber-200">
          <input type="checkbox" checked={ackRole} onChange={(e) => setAckRole(e.target.checked)} />
          {fill(t.ackRole!, { role: d.role ?? '' })}
        </label>
      )}
      {narrowing && (
        <fieldset className="flex flex-wrap gap-3 text-xs text-ink-soft">
          {d.narrowable.map((f) => (
            <label key={f} className="flex items-center gap-1" dir="ltr">
              <input type="checkbox" checked={keep.includes(f)} onChange={() => toggle(f)} />
              {f}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        {open && !narrowing && (
          <Button
            size="sm"
            disabled={busy || !ready}
            onClick={() => onDecide({ choice: 'confirm', ...acks })}
          >
            {t.allow}
          </Button>
        )}
        {open && d.narrowable.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            disabled={
              busy || (narrowing && (!ready || !keep.length || keep.length === d.narrowable.length))
            }
            onClick={() =>
              narrowing ? onDecide({ choice: 'narrow', fields: keep, ...acks }) : setNarrowing(true)
            }
          >
            {narrowing ? t.narrowApply : t.narrow}
          </Button>
        )}
        {(open || d.state === 'unsupported') && (
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => onDecide({ choice: 'deny' })}
          >
            {t.nobody}
          </Button>
        )}
        {(d.state === 'confirmed' || d.state === 'denied') && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => onDecide({ choice: 'revoke' })}
          >
            {t.undo}
          </Button>
        )}
      </div>
      <details className="text-xs text-ink-faint">
        <summary className="cursor-pointer">{t.details}</summary>
        <dl dir="ltr" className="mt-1 space-y-0.5">
          <div>
            {t.detailsId}: <code>{d.grant}</code> · {t.detailsSource}: {t[`source_${d.source}`]}
          </div>
          {d.rows.path.length > 0 && (
            <div>
              {t.detailsPath}: {d.rows.path.join(' → ')}
            </div>
          )}
          {d.pendingReasons.map((r) => (
            <div key={r}>{r}</div>
          ))}
          {d.confirmation && (
            <div>{fill(t.decidedBy!, { by: d.confirmation.by, rev: d.confirmation.revision })}</div>
          )}
        </dl>
      </details>
    </li>
  );
}
