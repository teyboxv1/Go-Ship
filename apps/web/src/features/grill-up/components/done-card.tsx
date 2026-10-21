import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function DoneCard({ busy, onDeeper }: { busy: boolean; onDeeper: () => void }) {
  return (
    <Card className="space-y-3 text-center">
      <p className="text-3xl" aria-hidden>
        🎯
      </p>
      <h2 className="text-lg font-semibold">Grill Up complete</h2>
      <p className="text-sm text-muted">
        Your Blueprint covers every area the frontend prompt needs. Tool selection and prompt
        generation come next (Stages 3–4).
      </p>
      <Button variant="secondary" disabled={busy} onClick={onDeeper}>
        Go deeper — ask me more
      </Button>
    </Card>
  );
}
