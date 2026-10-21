'use client';
import { useRouter } from 'next/navigation';
import { ErrorState } from '@/components/ui/state';
import { Greeting } from '../components/greeting';
import { IdeaComposer } from '../components/composer/idea-composer';
import { StarterChips } from '../components/starter-chips';
import { useProjectForm } from '../hooks/use-project-form';

export function ProjectInputContainer() {
  const router = useRouter();
  const form = useProjectForm((id) => router.push(`/projects/${id}`));
  const errorList = Object.entries(form.errors).filter(
    ([k]) => k !== 'name' && k !== 'referenceUrls',
  );
  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col items-center justify-center px-0 py-6 sm:py-10 font-sans text-ink">
      <div className="mb-8 w-full max-w-3xl sm:mb-12">
        <Greeting />
      </div>
      <form
        className="w-full max-w-2xl animate-fade-in"
        onSubmit={(e) => {
          e.preventDefault();
          form.submit();
        }}
        noValidate
      >
        <IdeaComposer
          values={form.values}
          errors={form.errors}
          submitting={form.submitting}
          canSubmit={form.canSubmit}
          suggestedName={form.suggestedName}
          onChange={form.set}
          onSubmit={form.submit}
        />
        <div className="mt-3 min-h-5 space-y-1 text-center text-xs">
          {errorList.map(([k, m]) => (
            <p
              key={k}
              id={k === 'ideaText' ? 'idea-error' : undefined}
              role="alert"
              className="text-danger"
            >
              {m}
            </p>
          ))}
          {errorList.length === 0 && (
            <p id="idea-hint" className="text-ink-faint">
              Saved exactly as you write it · drafts autosave
              <span className="hidden sm:inline">
                {' '}
                · <kbd className="font-sans">Ctrl</kbd>/<kbd className="font-sans">⌘</kbd>+
                <kbd className="font-sans">Enter</kbd> to continue
              </span>
            </p>
          )}
        </div>
        {form.submitError && (
          <div className="mt-3">
            <ErrorState message={form.submitError} />
          </div>
        )}
      </form>
      <div className="mt-4 w-full max-w-2xl">
        <StarterChips empty={!form.values.ideaText.trim()} onPick={form.applyStarter} />
      </div>
    </div>
  );
}
