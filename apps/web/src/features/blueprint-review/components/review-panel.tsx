import type { Blueprint, BlueprintItem, BlueprintSection, ItemStatus } from '@go-ship/schemas';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { BlueprintPanel } from '@/features/blueprint';

export interface ReviewPanelProps {
  blueprint: Blueprint;
  pending: number;
  saving: boolean;
  onSetStatus: (itemId: string, status: ItemStatus) => void;
  onFinalize: () => void;
}

const isGuess = (i: BlueprintItem, section: BlueprintSection) =>
  i.source === 'inferred' && !i.tag && section !== 'openQuestions';

export function ReviewPanel({
  blueprint,
  pending,
  saving,
  onSetStatus,
  onFinalize,
}: ReviewPanelProps) {
  const actions = (item: BlueprintItem, section: BlueprintSection) =>
    isGuess(item, section) && item.status === 'unconfirmed' ? (
      <>
        <button
          className="rounded px-1.5 text-xs text-emerald-700 hover:bg-emerald-50"
          disabled={saving}
          onClick={() => onSetStatus(item.id, 'confirmed')}
          aria-label={`Confirm: ${item.text}`}
        >
          ✓ Yes
        </button>
        <button
          className="rounded px-1.5 text-xs text-red-700 hover:bg-red-50"
          disabled={saving}
          onClick={() => onSetStatus(item.id, 'rejected')}
          aria-label={`Reject: ${item.text}`}
        >
          ✕ No
        </button>
      </>
    ) : null;

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="font-semibold">Step 1 · Did I understand you?</h2>
        <p className="text-sm text-muted">
          Items marked <b>AI guess</b> were not in your text. Confirm or reject them — anything left
          will be asked in Grill Up.
        </p>
      </div>
      <BlueprintPanel blueprint={blueprint} renderActions={actions} showRejected />
      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
        <Button onClick={onFinalize} disabled={saving}>
          Looks right — start Grill Up
        </Button>
        {pending > 0 && <span className="text-xs text-muted">{pending} guess(es) unreviewed</span>}
      </div>
    </Card>
  );
}
