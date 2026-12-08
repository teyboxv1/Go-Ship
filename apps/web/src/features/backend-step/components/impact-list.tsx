import type { OperationChange } from '@go-ship/schemas';

/**
 * C2 remediation: what one choice would change, before the person makes it (computed by the
 * server with the same code that saves the decision). A held action says what it waits for:
 * a permission, or a business rule no permission can unlock. Presentational.
 */
export function ImpactList({
  label,
  changes,
  t,
}: {
  label: string;
  changes: OperationChange[] | null | undefined;
  t: Record<string, string>;
}) {
  if (changes === undefined) return null;
  return (
    <div className="text-xs text-ink-soft">
      <span className="font-medium">{label}:</span>{' '}
      {changes === null ? (
        t.impactUnavailable
      ) : !changes.length ? (
        t.impactNone
      ) : (
        <ul className="list-disc ps-5">
          {changes.map((c) => (
            <li key={c.operation}>
              <span dir="ltr">{c.operation}</span>: {t[`op_${c.before}`]} → {t[`op_${c.after}`]}
              {c.after === 'held' && c.heldFor.length > 0 && (
                <> ({c.heldFor.map((h) => t[`heldFor_${h}`]).join(t.listSep)})</>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
