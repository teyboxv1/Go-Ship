import type { ContractDraftAiCall } from '@go-ship/schemas';
import type { ContractDraftInput } from './types';

const OWNED = /book|order|reserv|appointment|trip|cart|review/i;

interface Table {
  name: string;
  fields: { name: string; ref?: string; values?: string[]; type?: string }[];
}

/** `Booking: roomId→Room, date (date), status: pending|confirmed` → structured. */
function tables(lines: string[]): Table[] {
  return lines.map((l) => {
    const [name, rest = ''] = l.split(/:\s(.*)/s);
    const fields = rest
      .split(/,\s*(?![^(]*\))/)
      .filter(Boolean)
      .map((f) => {
        const ref = /^(\w+)→(\w+)/.exec(f);
        if (ref) return { name: ref[1]!, ref: ref[2]! };
        const en = /^(\w+): (.+)$/.exec(f);
        if (en) return { name: en[1]!, values: en[2]!.split('|') };
        const typed = /^(\w+) \((\w+)\)/.exec(f);
        return { name: typed?.[1] ?? f.trim(), type: typed?.[2] };
      });
    return { name: name!.trim(), fields };
  });
}

/** Deterministic stand-in for tests: one list query and one create per table, one invariant per rule. */
export function fakeContractDraft(i: ContractDraftInput): ContractDraftAiCall {
  const ts = tables(i.entities);
  const roles = i.roles.map((r) => r.replace(/\s*\(.*$/, ''));
  const admin =
    i.roles.find((r) => /\((admin|staff)\)/.test(r))?.replace(/\s*\(.*$/, '') ?? roles[0] ?? 'User';
  const user =
    i.roles.find((r) => /\(user\)/.test(r))?.replace(/\s*\(.*$/, '') ?? roles[0] ?? 'User';
  const status = (t: Table) => t.fields.find((f) => f.values && /status/i.test(f.name));
  const create = (t: Table) => `create${t.name}`;

  return {
    operations: ts.flatMap((t) => {
      const owned = OWNED.test(t.name);
      const ref = t.fields.find((f) => f.ref);
      const date = t.fields.find((f) => f.type === 'date' || f.type === 'timestamptz');
      const writes = t.fields
        .filter((f) => !/^(status|total|price|createdAt)$/i.test(f.name))
        .map((f) => f.name)
        .join(', ');
      const ops: ContractDraftAiCall['operations'] = [
        {
          name: `list${t.name}s`,
          source: `Browse ${t.name}`,
          kind: 'query',
          effect: 'read',
          exposure: owned ? 'authenticated' : 'public',
          entities: t.name,
          roles: roles.join(', '),
          writes: '',
          concurrency: 'none',
        },
        {
          name: create(t),
          source: `Create ${t.name}`,
          kind: 'command',
          effect: 'create',
          exposure: owned && i.guestAllowed ? 'public' : 'authenticated',
          entities: [t.name, ref?.ref].filter(Boolean).join(', '),
          roles: owned ? user : admin,
          writes,
          concurrency: owned && ref && date ? `unique:${t.name}(${ref.name},${date.name})` : 'none',
        },
      ];
      const st = status(t);
      if (st && st.values!.length > 1)
        ops.push({
          name: `update${t.name}Status`,
          source: `Change ${t.name} status`,
          kind: 'command',
          effect: 'transition',
          exposure: 'authenticated',
          entities: t.name,
          roles: admin,
          writes: 'status',
          concurrency: 'none',
        });
      return ops;
    }),
    invariants: i.rules.map((r) => ({
      rule: /^(R\d+)/.exec(r)?.[1] ?? r,
      statement: r.replace(/^R\d+\s*/, ''),
      enforcement: 'service',
      location: ts[0] ? create(ts[0]) : '',
      // C3: the fake types every rule as code the coding tool writes (an honest contract).
      kind: 'service',
      spec: `${ts[0] ? create(ts[0]) : '-'}: ${r.replace(/^R\d+\s*/, '')}`,
      critical: false,
    })),
    stateMachines: ts.flatMap((t) => {
      const st = status(t);
      if (!st || st.values!.length < 2) return [];
      const moves = st
        .values!.slice(1)
        .map((v, n) => `${st.values![n]}>${v} by ${admin} via update${t.name}Status`);
      return [`${t.name}.${st.name}: ${moves.join('; ')}`];
    }),
    queryPatterns: ts
      .filter((t) => t.fields.length)
      .map((t) => {
        const f = t.fields.filter((x) => !x.values).map((x) => x.name);
        return `${t.name}: filter ${f.slice(0, 2).join(',')}; sort ${f[0] ?? 'id'}; by list${t.name}s`;
      }),
    ownership: ts.filter((t) => OWNED.test(t.name)).map((t) => `${t.name}: customer`),
    checks: [],
    derived: [],
    // C2: proposals only (Go Ship resolves them; a person confirms them later).
    permissions: ts.flatMap((t) => {
      const owned = OWNED.test(t.name);
      const line = (role: string, actions: string, scope: 'all' | 'own') => ({
        role,
        entity: t.name,
        actions,
        scope,
        via: '',
        fields: '',
        where: '',
        reason: `${role} ${actions} ${t.name} rows.`,
        critical: owned,
      });
      return owned
        ? [line(user, 'read,create', 'own')]
        : [line('anyone', 'read', 'all'), line(admin, 'create', 'all')];
    }),
  };
}
