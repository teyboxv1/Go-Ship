'use client';
import { ErrorState, Loading } from '@/components/ui/state';
import { AnalyzeCard } from '../components/analyze-card';
import { ReviewPanel } from '../components/review-panel';
import { useBlueprintReview } from '../hooks/use-blueprint-review';

export function BlueprintReviewContainer({
  projectId,
  hasBlueprint,
  onFinalized,
}: {
  projectId: string;
  hasBlueprint: boolean;
  onFinalized: () => void;
}) {
  const r = useBlueprintReview(projectId, hasBlueprint, onFinalized);
  return (
    <div className="space-y-3">
      {r.error && <ErrorState message={r.error} />}
      {r.busy === 'loading' ? (
        <Loading />
      ) : r.blueprint ? (
        <ReviewPanel
          blueprint={r.blueprint}
          pending={r.pending}
          saving={r.busy === 'saving'}
          onSetStatus={r.setItemStatus}
          onFinalize={r.finalize}
        />
      ) : (
        <AnalyzeCard analyzing={r.busy === 'analyzing'} onAnalyze={r.analyze} />
      )}
    </div>
  );
}
