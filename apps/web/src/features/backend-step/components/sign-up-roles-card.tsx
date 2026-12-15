'use client';
import { useState } from 'react';
import type { RoleProvisioning } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

/** Who gets each role, and the owner's choice of the roles every new account gets (presentational). */
export function SignUpRolesCard({
  roles,
  t,
  busy,
  onSave,
}: {
  roles: RoleProvisioning[];
  t: Record<string, string>;
  busy: boolean;
  onSave: (roles: string[]) => void;
}) {
  const given = roles.filter((r) => r.signUp.given).map((r) => r.role);
  const [chosen, setChosen] = useState<string[]>(given);
  const [read, setRead] = useState(false);
  const changed = chosen.length !== given.length || chosen.some((r) => !given.includes(r));
  const toggle = (role: string) =>
    setChosen((now) => (now.includes(role) ? now.filter((r) => r !== role) : [...now, role]));
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <div>
        <h2 className="font-semibold text-ink">{t.roles}</h2>
        <p className="text-sm text-ink-soft">{t.rolesIntro}</p>
      </div>
      <ul className="space-y-2">
        {roles.map((r) => (
          <li key={r.role} className="rounded-lg border border-line p-3 text-sm">
            <label className="flex items-center gap-2 font-medium text-ink">
              <input
                type="checkbox"
                checked={chosen.includes(r.role)}
                disabled={busy || !r.signUp.eligible}
                onChange={() => toggle(r.role)}
              />
              <span dir="ltr">{r.role}</span>
              {r.signUp.given && <Badge tone="neutral">{t.signUpGiven}</Badge>}
              {r.mode === 'unavailable' && <Badge tone="danger">{t.roleUnavailable}</Badge>}
            </label>
            {r.signUp.eligible ? (
              r.signUp.allows.length > 0 && (
                <details className="mt-1 text-ink-soft">
                  <summary>{t.signUpAllows}</summary>
                  <ul className="list-disc ps-5" dir="ltr">
                    {r.signUp.allows.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </details>
              )
            ) : (
              <p className="mt-1 text-ink-soft" dir="ltr">
                {r.signUp.reason}
              </p>
            )}
          </li>
        ))}
      </ul>
      {changed && (
        <div className="space-y-2">
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" checked={read} onChange={() => setRead((x) => !x)} />
            <span>{t.signUpAck}</span>
          </label>
          <Button size="sm" disabled={busy || !read} onClick={() => onSave(chosen)}>
            {t.signUpSave}
          </Button>
        </div>
      )}
    </section>
  );
}
