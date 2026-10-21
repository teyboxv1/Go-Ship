import { ProjectInputContainer } from '@/features/project-input';
import { RecentProjectsContainer } from '@/features/project-list';
import { requireSignedIn } from '@/server/require-user';

export default async function HomePage() {
  await requireSignedIn('/');
  return (
    <div className="pb-16">
      <ProjectInputContainer />
      <div className="mx-auto mt-16 w-full max-w-2xl px-4">
        <RecentProjectsContainer limit={4} />
      </div>
    </div>
  );
}
