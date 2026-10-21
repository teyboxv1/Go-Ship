import type { ProjectStatus } from '@go-ship/schemas';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/** Shown once the Blueprint is confirmed: entry point to Grill Up. */
export function NextStep({ projectId, status }: { projectId: string; status: ProjectStatus }) {
  const started = status !== 'confirmed';
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-semibold">Step 2 · Grill Up</h2>
        <p className="text-sm text-muted">
          {started
            ? 'Continue answering questions to complete your requirements.'
            : 'Your Blueprint is confirmed. Answer a few focused questions to complete it.'}
        </p>
      </div>
      <Link href={`/projects/${projectId}/grill`}>
        <Button>{started ? 'Continue Grill Up' : 'Start Grill Up'}</Button>
      </Link>
    </Card>
  );
}
