import { ProjectListContainer } from '@/features/project-list';

export default function HomePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Your projects</h1>
      <ProjectListContainer />
    </div>
  );
}
