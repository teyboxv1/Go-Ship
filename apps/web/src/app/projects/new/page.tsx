import { ProjectInputContainer } from '@/features/project-input';

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Describe your idea</h1>
      <ProjectInputContainer />
    </div>
  );
}
