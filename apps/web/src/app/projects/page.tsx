import { RecentProjectsContainer } from '@/features/project-list';
import { requireSignedIn } from '@/server/require-user';

export default async function ProjectsPage() {
  await requireSignedIn('/projects');
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <RecentProjectsContainer />
    </div>
  );
}
