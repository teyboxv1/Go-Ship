import type { Project } from '@go-ship/schemas';
import Link from 'next/link';

export function ProjectList({ projects }: { projects: Project[] }) {
  return (
    <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
      {projects.map((p) => (
        <li key={p.id}>
          <Link
            href={`/projects/${p.id}`}
            className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50"
          >
            <span className="font-medium">{p.input.name}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-muted">
              {p.status}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
