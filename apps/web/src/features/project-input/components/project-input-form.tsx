import { IDEA_MAX_CHARS, IDEA_MIN_CHARS } from '@go-ship/schemas';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import { ErrorState } from '@/components/ui/state';
import type { FormValues } from '../hooks/use-project-form';

const PROJECT_TYPES = [
  ['landing-page', 'Landing page'],
  ['web-app', 'Web application'],
  ['saas-dashboard', 'SaaS dashboard'],
  ['other', 'Other'],
  ['not-sure', 'Not sure'],
] as const;
const EXPERTISE = [
  ['non-technical', 'Non-technical'],
  ['semi-technical', 'Semi-technical'],
  ['vibe-coder', 'Vibe coder'],
] as const;

export interface ProjectInputFormProps {
  values: FormValues;
  errors: Record<string, string>;
  submitting: boolean;
  submitError: string | null;
  onChange: <K extends keyof FormValues>(key: K, value: FormValues[K]) => void;
  onSubmit: () => void;
}

/** Presentational only: renders values, reports changes. */
export function ProjectInputForm({
  values,
  errors,
  submitting,
  submitError,
  onChange,
  onSubmit,
}: ProjectInputFormProps) {
  const count = values.ideaText.length;
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      noValidate
    >
      <Field label="Project name" htmlFor="name" error={errors.name}>
        <input
          id="name"
          className={inputClass}
          value={values.name}
          maxLength={80}
          onChange={(e) => onChange('name', e.target.value)}
        />
      </Field>
      <Field
        label="Describe your idea"
        htmlFor="ideaText"
        error={errors.ideaText}
        hint={
          <span className={count > IDEA_MAX_CHARS ? 'text-danger' : ''}>
            {count.toLocaleString()} / {IDEA_MAX_CHARS.toLocaleString()} characters · minimum{' '}
            {IDEA_MIN_CHARS}. Any language is fine.
          </span>
        }
      >
        <textarea
          id="ideaText"
          dir="auto"
          rows={10}
          className={inputClass}
          value={values.ideaText}
          onChange={(e) => onChange('ideaText', e.target.value)}
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Project type" htmlFor="projectType" error={errors.projectType}>
          <select
            id="projectType"
            className={inputClass}
            value={values.projectType}
            onChange={(e) => onChange('projectType', e.target.value as FormValues['projectType'])}
          >
            {PROJECT_TYPES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Your experience" htmlFor="expertise" error={errors.expertise}>
          <select
            id="expertise"
            className={inputClass}
            value={values.expertise}
            onChange={(e) => onChange('expertise', e.target.value as FormValues['expertise'])}
          >
            {EXPERTISE.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={values.hasExisting}
          onChange={(e) => onChange('hasExisting', e.target.checked)}
        />
        I already have something built
      </label>
      {values.hasExisting && (
        <Field label="What exists already?" htmlFor="existing" error={errors.existingProject}>
          <textarea
            id="existing"
            dir="auto"
            rows={3}
            className={inputClass}
            value={values.existingDescription}
            onChange={(e) => onChange('existingDescription', e.target.value)}
          />
        </Field>
      )}
      <Field
        label="Reference URLs (optional)"
        htmlFor="urls"
        hint="Separate with spaces or new lines."
        error={errors.referenceUrls}
      >
        <textarea
          id="urls"
          rows={2}
          className={inputClass}
          value={values.referenceUrls}
          onChange={(e) => onChange('referenceUrls', e.target.value)}
        />
      </Field>
      {submitError && <ErrorState message={submitError} />}
      <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
        {submitting ? 'Saving…' : 'Save idea'}
      </Button>
    </form>
  );
}
