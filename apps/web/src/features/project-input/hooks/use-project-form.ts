'use client';
import { ProjectInputSchema, type ProjectInputDraft } from '@go-ship/schemas';
import { useCallback, useState } from 'react';
import { ApiError } from '@/lib/api-client/http';
import { projectsApi } from '@/lib/api-client/projects';
import { useDraft } from './use-draft';

export type FormValues = {
  name: string;
  ideaText: string;
  projectType: ProjectInputDraft['projectType'];
  expertise: ProjectInputDraft['expertise'];
  hasExisting: boolean;
  existingDescription: string;
  referenceUrls: string;
  preferredTool: string;
};

const EMPTY: FormValues = {
  name: '',
  ideaText: '',
  projectType: 'not-sure',
  expertise: 'non-technical',
  hasExisting: false,
  existingDescription: '',
  referenceUrls: '',
  preferredTool: '',
};

/** Form values → API payload. Idea text is passed through untouched. */
export function toPayload(v: FormValues): ProjectInputDraft {
  return {
    name: v.name,
    ideaText: v.ideaText,
    projectType: v.projectType,
    expertise: v.expertise,
    existingProject: {
      hasExisting: v.hasExisting,
      ...(v.hasExisting && v.existingDescription ? { description: v.existingDescription } : {}),
    },
    referenceUrls: v.referenceUrls.split(/\s+/).filter(Boolean),
    ...(v.preferredTool ? { preferredTool: v.preferredTool } : {}),
  };
}

export function useProjectForm(onCreated: (id: string) => void) {
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const clearDraft = useDraft(
    'go-ship:new-project-draft',
    values,
    useCallback((v: FormValues) => setValues(v), []),
  );

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function submit() {
    setSubmitError(null);
    const payload = toPayload(values);
    // Same schema as the server: errors show before any request.
    const parsed = ProjectInputSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((i) => [String(i.path[0] ?? 'form'), i.message]),
        ),
      );
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const { project } = await projectsApi.create(payload);
      clearDraft();
      onCreated(project.id);
    } catch (e) {
      setSubmitError(
        e instanceof ApiError ? e.message : 'Could not save. Your text is kept — please retry.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return { values, set, errors, submitting, submitError, submit };
}
