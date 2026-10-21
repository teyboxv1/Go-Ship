import { redirect } from 'next/navigation';

/** Grill Up now happens inside the project workspace. */
export default async function GrillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/projects/${id}`);
}
