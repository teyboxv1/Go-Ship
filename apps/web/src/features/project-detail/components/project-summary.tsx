import type { ProjectInput } from '@go-ship/schemas';
import { Card } from '@/components/ui/card';

export function ProjectSummary({ input, ideaText }: { input: ProjectInput; ideaText: string }) {
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-slate-100 px-2 py-0.5">{input.projectType}</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5">{input.expertise}</span>
      </div>
      <div>
        <h2 className="mb-2 text-sm font-medium text-muted">
          Your idea (stored exactly as written)
        </h2>
        <p dir="auto" className="whitespace-pre-wrap break-words text-sm">
          {ideaText}
        </p>
      </div>
      <p className="text-xs text-muted">
        Next stages (AI Understanding, Grill Up) are available through the MCP server and will
        appear here in M1.
      </p>
    </Card>
  );
}
