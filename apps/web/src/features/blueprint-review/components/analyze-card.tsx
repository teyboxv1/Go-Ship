import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function AnalyzeCard({
  analyzing,
  onAnalyze,
}: {
  analyzing: boolean;
  onAnalyze: () => void;
}) {
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Step 1 · Let the AI understand your idea</h2>
      <p className="text-sm text-muted">
        Go Ship turns your description into a structured Blueprint. You will check everything it
        guessed before moving on.
      </p>
      <Button onClick={onAnalyze} disabled={analyzing}>
        {analyzing ? 'Analyzing…' : 'Analyze my idea'}
      </Button>
    </Card>
  );
}
