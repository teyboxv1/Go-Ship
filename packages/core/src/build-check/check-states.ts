import type { SnapshotFile } from '@go-ship/schemas';
import type { CheckContext, Draft } from './context';
import { codeFiles } from './text';

const VIEW =
  /(^|\/)(app\/.*page|pages\/|screens?\/|views?\/|routes?\/)|(Page|Screen|View)\.(t|j)sx?$/;
const SHOWS_DATA =
  /\.map\(\s*\(?[\w{]|use[A-Z]\w*(Query|Data|Fetch|Items|List)\(|\bfetch\(|services?\//;
const LOADING = /isLoading|isPending|loading|Skeleton|Spinner|<Suspense|aria-busy/i;
const EMPTY =
  /\.length\s*(===|==|<)\s*[01]\b|!\w+(\?\.|\.)length|\.length\s*\?|EmptyState|empty|no \w+ (yet|found)|nothing (here|yet)|لا يوجد|لا توجد/i;
const ERROR = /isError|\berror\b|catch\s*\(|ErrorBoundary|onError|خطأ/i;
const FORM = /<form\b|onSubmit=|handleSubmit\(/;
const FORM_FEEDBACK = /error|invalid|required|aria-invalid|toast|setErrors?\(|message/i;

/** Next.js loading.tsx / error.tsx next to (or above) a page also count. */
const hasSibling = (files: SnapshotFile[], page: string, name: 'loading' | 'error') => {
  const dir = page.split('/').slice(0, -1);
  for (let i = dir.length; i > 0; i--) {
    const base = dir.slice(0, i).join('/');
    if (
      files.some((f) =>
        new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/${name}\\.(t|j)sx?$`).test(
          f.path,
        ),
      )
    )
      return true;
  }
  return false;
};

/** Data views need loading, empty and error states; forms need validation feedback (polish phase). */
export function checkStates(ctx: CheckContext): {
  findings: Draft[];
  viewsChecked: number;
  viewsMissing: number;
} {
  const files = codeFiles(ctx.snapshot);
  const views = files.filter((f) => VIEW.test(f.path) && SHOWS_DATA.test(f.content));
  const findings: Draft[] = [];
  let viewsMissing = 0;
  for (const v of views) {
    const missing = [
      !(LOADING.test(v.content) || hasSibling(files, v.path, 'loading')) && 'loading',
      !EMPTY.test(v.content) && 'empty',
      !(ERROR.test(v.content) || hasSibling(files, v.path, 'error')) && 'error',
    ].filter((x): x is string => !!x);
    if (!missing.length) continue;
    viewsMissing++;
    findings.push({
      category: 'state',
      severity: 'major',
      title: `Missing ${missing.join(', ')} state in ${v.path.split('/').slice(-2).join('/')}`,
      detail: 'This screen shows data but does not handle every state the user can hit.',
      evidence: [{ path: v.path }],
      fix: `In \`${v.path}\`, add ${missing.map((m) => (m === 'loading' ? 'a loading state (skeleton or spinner while data loads)' : m === 'empty' ? 'an empty state (friendly message + next action when the list is empty)' : 'an error state (message + retry when loading fails)')).join(', ')}.`,
    });
  }
  const forms = files.filter((f) => FORM.test(f.content) && !FORM_FEEDBACK.test(f.content));
  for (const f of forms.slice(0, 5)) {
    findings.push({
      category: 'state',
      severity: 'minor',
      title: `Form without validation feedback in ${f.path.split('/').pop()}`,
      detail: 'Users get no message when they type something wrong or when saving fails.',
      evidence: [{ path: f.path }],
      fix: `In \`${f.path}\`, validate the fields, show a clear message next to invalid fields, and show success/error feedback after submit.`,
    });
  }
  return { findings, viewsChecked: views.length, viewsMissing };
}
