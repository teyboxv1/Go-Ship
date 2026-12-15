'use client';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/state';
import { Thinking } from '@/features/workspace/components/message';
import { useI18n } from '@/lib/i18n/language-provider';
import { BackendPhaseCard } from '../components/backend-phase-card';
import { ChecksCard } from '../components/checks-card';
import { RulesCard, TablesCard } from '../components/data-cards';
import { DecisionsCard } from '../components/decisions-card';
import { EvidenceCard } from '../components/evidence-card';
import { PermissionsCard } from '../components/permissions-card';
import { RuleStatusCard } from '../components/rule-status-card';
import { SecurityUpdateCard } from '../components/security-update-card';
import { SignUpRolesCard } from '../components/sign-up-roles-card';
import { TargetCard } from '../components/target-card';
import { backendCopy } from '../copy';
import { useBackend } from '../hooks/use-backend';
import { usePermissions } from '../hooks/use-permissions';
import { permissionCopy } from '../permission-copy';
import { ruleStatusCopy } from '../rule-status-copy';

const Skeleton = () => (
  <div className="space-y-3" aria-busy="true">
    <div className="h-36 animate-pulse rounded-xl bg-hover" />
    {[0, 1, 2].map((i) => (
      <div key={i} className="h-20 animate-pulse rounded-xl bg-hover" />
    ))}
  </div>
);

/** Phase 2 Backend step: plan, decisions, tables, rules, backend phases and the ZIP. */
export function BackendScreen({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const c = backendCopy[lang];
  const t = permissionCopy[lang];
  const s = useBackend(projectId);
  const { contract, pack } = s;
  const p = usePermissions(
    projectId,
    contract && contract.target !== 'none' ? contract.revision : null,
    s.refresh,
  );
  const working = s.busy !== null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-semibold tracking-tight text-xl text-ink">{c.title}</h1>
          <p className="text-sm text-ink-soft">{c.intro}</p>
        </div>
        {contract && (
          <Button variant="ghost" size="sm" disabled={working} onClick={s.plan}>
            {c.replan}
          </Button>
        )}
      </div>
      {s.error && <ErrorState message={s.error} />}
      {s.busy === 'loading' && <Skeleton />}
      {s.busy === 'plan' && <Thinking label={c.planning!} />}

      {s.busy !== 'loading' && !contract && s.busy !== 'plan' && (
        <EmptyState
          title={c.notPlanned!}
          action={
            <Button disabled={working} onClick={s.plan}>
              {c.plan}
            </Button>
          }
        />
      )}

      {contract && pack && (
        <>
          <TargetCard
            contract={contract}
            stack={pack.stack}
            copy={c}
            busy={working}
            onChooseStack={s.chooseStack}
          />
          {contract.target === 'none' ? (
            <p className="text-sm text-ink-soft">{c.noBackend}</p>
          ) : (
            <>
              {pack.securityUpdate && <SecurityUpdateCard update={pack.securityUpdate} copy={c} />}
              {p.error && (
                <ErrorState message={p.error.code === 'CONFLICT' ? t.stale! : p.error.message} />
              )}
              {p.view && (
                <PermissionsCard
                  view={p.view}
                  t={t}
                  busy={p.busy || working}
                  changes={p.changes}
                  onSubmit={p.submit}
                  onPreview={p.preview}
                />
              )}
              {p.view && p.view.roles.length > 0 && (
                <SignUpRolesCard
                  key={p.view.revision}
                  roles={p.view.roles}
                  t={t}
                  busy={p.busy || working}
                  onSave={p.setSignUp}
                />
              )}
              <DecisionsCard contract={contract} copy={c} />
              <TablesCard contract={contract} copy={c} />
              {pack.ruleStatus && (
                <RuleStatusCard rules={pack.ruleStatus} copy={ruleStatusCopy[lang]} />
              )}
              <RulesCard contract={contract} copy={c} />
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-ink">{c.phases}</h2>
                    <p className="text-sm text-ink-soft">
                      {c.phasesIntro!.replace('{cmd}', pack.stack.testCommand)}
                    </p>
                  </div>
                  {pack.phases.length > 0 && (
                    <Button disabled={working} onClick={s.download}>
                      {s.busy === 'download' ? c.downloading : c.download}
                    </Button>
                  )}
                </div>
                {pack.blocked.length > 0 && <ErrorState message={c.blocked!} />}
                <ol className="space-y-2">
                  {pack.phases.map((p, i) => (
                    <BackendPhaseCard
                      key={p.id}
                      n={i + 1}
                      total={pack.phases.length}
                      title={p.title}
                      summary={p.summary}
                      markdown={p.markdown}
                      copy={c}
                    />
                  ))}
                </ol>
              </section>
              {p.view && <EvidenceCard operations={p.view.operations} t={t} />}
              <ChecksCard checks={s.checks} copy={c} />
              <details className="rounded-xl border border-line bg-surface p-4 text-sm">
                <summary className="cursor-pointer text-ink-soft">
                  {c.files} ({pack.files.length})
                </summary>
                <ul dir="ltr" className="mt-2 space-y-1 text-ink-faint">
                  {pack.files.map((f) => (
                    <li key={f.path}>
                      <code className="break-all">{f.path}</code>
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </>
      )}
    </div>
  );
}
