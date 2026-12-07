import type {
  BackendContractContent,
  ConfirmDecisionsInput,
  DecisionRecord,
  Grant,
  PermissionDecisionInput,
  PermissionDecisionView,
} from '@go-ship/schemas';
import { DomainError } from '../../shared/result';
import { grantContext } from '../grants/context';
import { grantReport } from '../grants/report';
import { grantId, grantSemantics } from '../grants/semantics';
import { validateContract } from '../validate';
import { proposalOf } from './proposal';
import { asDecision, decisionView, operationStates, unsupportedReasons } from './view';

/*
 * C2-E: a project editor's decisions applied to the stored contract, producing the next revision.
 * The submission names each permission with the meaning and context hashes it was shown and the
 * revision it saw; all three must match the stored contract exactly, or nothing is applied (a
 * stale or forged payload). The status, the confirmation and its provenance are made here, never
 * taken from the client. Activation and revocation then follow from validation (C2-C history).
 */

type C = BackendContractContent & { revision: number };

export interface Actor {
  by: string;
  at: string;
  channel: DecisionRecord['channel'];
}

export interface DecisionsOutcome {
  /** The next revision's content, or the stored one when nothing changed. */
  content: BackendContractContent;
  changed: boolean;
  records: DecisionRecord[];
}

const fail = (message: string): never => {
  throw new DomainError('VALIDATION', message);
};

function checked(c: C, d: PermissionDecisionInput): Grant {
  const g = c.grants.find((x) => x.id === d.grant);
  if (!g) return fail(`Permission ${d.grant} is not part of revision ${c.revision}.`);
  if (grantId(g) !== g.id || grantSemantics(g) !== d.semantics)
    fail(
      `Permission ${d.grant} does not have the meaning that was submitted. Reload and decide again.`,
    );
  if (grantContext(c, g) !== d.context)
    fail(
      `The tables permission ${d.grant} relies on are not the ones that were submitted. Reload and decide again.`,
    );
  return g;
}

function decided(
  g: Grant,
  actor: Actor,
  revision: number,
  choice: 'yes' | 'narrowed' | 'denied',
  c: C,
): Grant {
  return {
    ...asDecision(g, `D-r${revision}`),
    status: choice === 'denied' ? 'proposed' : 'confirmed',
    confirmation: {
      revision,
      semantics: grantSemantics(g),
      context: grantContext(c, g),
      by: actor.by,
      at: actor.at,
      choice,
    },
  };
}

function allowable(c: C, g: Grant, v: PermissionDecisionView, d: PermissionDecisionInput) {
  const gaps = unsupportedReasons(c, g);
  if (gaps.length)
    fail(`${g.id} cannot be implemented as written, so it cannot be confirmed: ${gaps.join(' ')}`);
  if (v.needsAcknowledgement && !d.acknowledgeBroad)
    fail(
      `${g.id} gives broad access to private or sensitive data. Read the warning and confirm it explicitly.`,
    );
  if (v.roleNewlyRequired && !d.acknowledgeRole)
    fail(
      `Confirming ${g.id} makes the ${v.role} role required: accounts without it, including every new sign-up, lose this access until you give them the role. Read the warning and confirm it explicitly.`,
    );
}

function narrowed(c: C, g: Grant, v: PermissionDecisionView, fields: string[] | undefined): Grant {
  const keep = [...new Set(fields ?? [])];
  if (
    !keep.length ||
    keep.length >= v.narrowable.length ||
    keep.some((f) => !v.narrowable.includes(f))
  )
    fail(
      `Narrowing ${g.id} must keep some, not all, of: ${v.narrowable.join(', ') || '(nothing to narrow)'}.`,
    );
  const meaning = {
    ...g,
    fields: {
      kind: 'list' as const,
      fields: keep.sort().map((field) => ({ entity: g.entity, field })),
    },
  };
  return { ...meaning, id: grantId(meaning) };
}

export function applyDecisions(
  c: C,
  earlier: BackendContractContent[],
  input: ConfirmDecisionsInput,
  actor: Actor,
): DecisionsOutcome {
  if (input.revision !== c.revision)
    throw new DomainError(
      'CONFLICT',
      `These decisions were made on revision ${input.revision}, but the backend is now at revision ${c.revision}. Reload and decide again.`,
    );
  const ids = input.decisions.map((d) => d.grant);
  if (new Set(ids).size !== ids.length) fail('Each permission may be decided once per submission.');
  const next = c.revision + 1;
  const ops = grantReport(c).operations;
  const states = operationStates(c);
  const grants = new Map(c.grants.map((g) => [g.id, g]));
  const touched = new Set<string>();
  const records: DecisionRecord[] = [];
  for (const d of input.decisions) {
    const g = checked(c, d);
    const v = decisionView(c, g, ops, states);
    const record = (result?: string) =>
      records.push({
        revision: next,
        basedOn: c.revision,
        grant: g.id,
        semantics: d.semantics,
        context: d.context,
        choice: d.choice,
        ...(result ? { result } : {}),
        by: actor.by,
        at: actor.at,
        channel: actor.channel,
      });
    switch (d.choice) {
      case 'confirm':
        if (v.state === 'confirmed') continue;
        allowable(c, g, v, d);
        grants.set(g.id, decided(g, actor, next, 'yes', c));
        break;
      case 'narrow': {
        const n = narrowed(c, g, v, d.fields);
        allowable(c, n, decisionView(c, n, ops, states), d);
        grants.set(g.id, decided(g, actor, next, 'denied', c));
        grants.set(n.id, decided(n, actor, next, 'narrowed', c));
        touched.add(n.id);
        record(n.id);
        touched.add(g.id);
        continue;
      }
      case 'deny':
        if (v.state === 'denied') continue;
        grants.set(g.id, decided(g, actor, next, 'denied', c));
        break;
      case 'revoke':
        if (v.state !== 'confirmed' && v.state !== 'denied')
          fail(`${g.id} has no decision to undo.`);
        if (g.source.kind !== 'decision')
          grants.set(g.id, { ...g, status: 'proposed', confirmation: null });
        else {
          const proposal = proposalOf(g.id, [...earlier, c]);
          if (proposal) grants.set(g.id, proposal);
          else grants.delete(g.id);
        }
        break;
    }
    touched.add(g.id);
    record();
  }
  if (!records.length) return { content: c, changed: false, records };
  // Decisions made now replace the stored ones for the same meaning; nothing else changes hands.
  const previous = { ...c, grants: c.grants.filter((g) => !touched.has(g.id)) };
  const content = validateContract(
    { ...c, grants: [...grants.values()], validation: [] },
    previous,
    earlier,
  );
  return {
    content: { ...content, decisionLog: [...(c.decisionLog ?? []), ...records] },
    changed: true,
    records,
  };
}
