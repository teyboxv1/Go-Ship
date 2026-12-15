import type {
  BackendContractContent,
  Policy,
  RoleSignUp,
  SetSignUpRolesInput,
  SignUpPolicy,
} from '@go-ship/schemas';
import { DomainError } from '../../shared/result';
import { grantedRole } from '../access/roles';
import { finding } from '../validate/finding';
import type { Actor } from './apply';
import { unprovisionable } from './provisioning';
import { sentenceOf } from './sentence';

/*
 * The registration policy: the roles a new account gets. The owner chooses them; Go Ship refuses
 * a role that would hand anyone who registers more than their own rows. The check is repeated on
 * every revision: when a role later gains wider access, sign-up stops giving it.
 */

type C = BackendContractContent;

/** Names that mean "works for the app": never given by registration, whatever they may do today. */
const PRIVILEGED =
  /\b(admin|administrator|super ?(user|admin)|root|staff|employee|manager|moderator|operator|support|auditor)s?\b/i;

/** What one rule of the role reaches beyond the person's own rows, or null. */
function reach(c: C, p: Policy): string | null {
  if (p.condition === 'own' || p.condition === 'none') return null;
  const whose = p.condition === 'tenant' ? "its whole shop's" : "everyone's";
  if (p.action !== 'read') return `it can ${p.action} ${whose} ${p.entity} rows`;
  if (p.condition === 'tenant') return `it can read ${whose} ${p.entity} rows`;
  const e = c.entities.find((x) => x.name === p.entity);
  if (!e) return `it can read every ${p.entity} row`;
  const fields = e.fields.filter((f) => !p.fields || p.fields.includes(f.column));
  if (fields.some((f) => f.pii || f.staffOnly))
    return `it can read personal or staff-only data on ${whose} ${p.entity} rows`;
  return !p.fields && e.owner.via !== 'none'
    ? `it can read every detail of ${whose} ${p.entity} rows`
    : null;
}

/** Why sign-up may not give this role, or null when the owner may choose it. */
export function signUpRefusal(c: C, role: string): string | null {
  const never = unprovisionable(c, role);
  if (never) return never;
  const name = role.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  if (PRIVILEGED.test(name))
    return `${role} is a role for people who run the app. Give it to each person yourself.`;
  const wide = c.policies
    .filter((p) => p.role === role)
    .map((p) => reach(c, p))
    .find((x) => x !== null);
  return wide ? `Anyone can register, and ${wide}. Give this role to each person yourself.` : null;
}

/** Roles whose holders are looked up: the ones a new account cannot use the app without. */
const usedRoles = (c: C) =>
  c.roles.map((r) => r.name).filter((r) => c.policies.some((p) => p.role === r));

/** The role's line in the review: eligible or not, and what it would give every new account. */
export function roleSignUp(c: C, role: string): RoleSignUp {
  const refusal = signUpRefusal(c, role);
  const allows = c.grants
    .filter((g) => g.status === 'confirmed' && g.principal.kind === 'role')
    .filter((g) => g.principal.kind === 'role' && g.principal.role === role)
    .map((g) =>
      sentenceOf(g, g.fields.kind === 'list' ? g.fields.fields.map((f) => f.field) : 'all'),
    );
  return {
    given: !!c.signUp?.roles.includes(role),
    eligible: !refusal,
    reason:
      refusal ??
      'You can let sign-up give this role. Everyone who registers then gets it at once, with no approval step.',
    allows: [...new Set(allows)],
  };
}

export interface SignUpOutcome {
  content: C;
  changed: boolean;
}

/** The owner's registration decision applied to the stored contract (a new revision). */
export function applySignUpRoles(
  c: C & { revision: number },
  input: Omit<SetSignUpRolesInput, 'acknowledge'>,
  actor: Actor,
): SignUpOutcome {
  if (input.revision !== c.revision)
    throw new DomainError(
      'CONFLICT',
      `This decision was made on revision ${input.revision}, but the backend is now at revision ${c.revision}. Reload and decide again.`,
    );
  const roles = [...new Set(input.roles)].sort();
  for (const r of roles) {
    const why = signUpRefusal(c, r);
    if (why) throw new DomainError('VALIDATION', `Sign-up cannot give ${r}: ${why}`);
  }
  const before = c.signUp?.roles ?? null;
  if (before ? before.join('\n') === roles.join('\n') : !roles.length)
    return { content: c, changed: false };
  const signUp: SignUpPolicy = { roles, revision: c.revision + 1, ...actor };
  return { content: { ...c, signUp }, changed: true };
}

/**
 * Carries the decision into a recompiled or re-decided revision, without any role that is no longer
 * safe to give to everyone (its access grew): removed, with a finding, never kept silently.
 */
export function keepSignUp(c: C, previous: C | null): C {
  const signUp = c.signUp ?? previous?.signUp;
  if (!signUp) return c;
  const lost = signUp.roles.filter((r) => signUpRefusal(c, r));
  return {
    ...c,
    signUp: { ...signUp, roles: signUp.roles.filter((r) => !lost.includes(r)) },
    validation: [
      ...c.validation,
      ...lost.map((r) =>
        finding(
          11,
          'sign-up-role-removed',
          'judgment',
          `New accounts no longer get the ${r} role: ${signUpRefusal(c, r)}`,
          r,
        ),
      ),
    ],
  };
}

/** Checked roles a new account lacks and the owner has not decided about (the review asks). */
export const undecidedSignUp = (c: C): string[] =>
  c.signUp ? [] : usedRoles(c).filter((r) => grantedRole(c, r) && !signUpRefusal(c, r));
