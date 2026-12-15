import type {
  BuildSpecContent,
  ContractEntity,
  ContractField,
  ContractRole,
  ContractTarget,
} from '@go-ship/schemas';
import { fieldFromSpec } from './field-types';
import { findName, snake, tableName } from './names';

const ID: ContractField = {
  name: 'id',
  column: 'id',
  type: 'uuid',
  nullable: false,
  unique: true,
  pii: false,
  serverOnly: true,
  staffOnly: false,
  notes: 'Primary key',
};

/** `Order` + `OrderLine`, `Cart` + `CartItem`: the child belongs to one parent (1:N, not M:N). */
const isComposition = (parent: string, child: string) =>
  child.toLowerCase().startsWith(parent.toLowerCase()) ||
  /(line|item|entry|detail)s?$/i.test(child);

/**
 * Tables from the build spec, by code (no AI): one table per entity with a uuid primary key and
 * typed columns. A list of another entity becomes either a link on the child (`Order.lines` →
 * `order_lines.order_id`, the child belongs to one parent) or a junction table for a real
 * many-to-many list (`Perfume.tags` → `perfume_tags`).
 */
export function deriveEntities(spec: BuildSpecContent): ContractEntity[] {
  const names = spec.entities.map((e) => e.name);
  const junctions: ContractEntity[] = [];
  const children: { parent: string; child: string }[] = [];
  const entities = spec.entities.map((e): ContractEntity => {
    const fields: ContractField[] = [ID];
    for (const f of e.fields) {
      if (/^(id|uuid)$/i.test(f.name)) continue;
      // Sign-in secrets live with the auth provider (hashed), never in an app table.
      if (CREDENTIAL.test(f.name)) continue;
      const field = fieldFromSpec(f, names);
      // Every table already gets created_at / updated_at (audit columns).
      if (field.column === 'created_at' || field.column === 'updated_at') continue;
      if (field.type === 'ref' && field.notes.startsWith('many')) {
        if (isComposition(e.name, field.ref!)) children.push({ parent: e.name, child: field.ref! });
        else junctions.push(junction(e.name, field.ref!));
        continue;
      }
      fields.push(field);
    }
    return {
      name: e.name,
      table: tableName(e.name),
      kind: 'core',
      description: e.description,
      owner: { via: 'none', path: [] },
      fields,
      uniques: [],
      checks: [],
      exclusions: [],
      softDelete: false,
      audit: true,
    };
  });
  children.push(...relationLinks(spec, names));
  for (const { parent, child } of children) {
    const c = entities.find((x) => x.name === child);
    if (!c || c.fields.some((f) => f.type === 'ref' && f.ref === parent)) continue;
    c.fields.splice(1, 0, childLink(parent));
  }
  const seen = new Set<string>();
  return [...entities, ...junctions.filter((j) => !seen.has(j.table) && seen.add(j.table))];
}

/**
 * "belongs to Order" on OrderItem, or "has many OrderItem" on Order: the child needs its link to
 * the parent even when the spec's field list forgot it (S5 gap 24 — order lines with no order).
 */
function relationLinks(spec: BuildSpecContent, names: string[]) {
  const out: { parent: string; child: string }[] = [];
  for (const e of spec.entities)
    for (const rel of e.relations.flatMap((r) => r.split(/[;,]/))) {
      const up = /^\s*(?:belongs to|is part of)\s+(?:one\s+|an?\s+)?(\w+)/i.exec(rel);
      const down = /^\s*has many\s+(\w+)/i.exec(rel);
      const parent = up && findName(names, up[1]!);
      const child = down && findName(names, down[1]!);
      if (parent && parent !== e.name) out.push({ parent, child: e.name });
      if (child && child !== e.name) out.push({ parent: e.name, child });
    }
  return out;
}

/** Mock sign-in fields a frontend spec may carry (`password`, `otpCode`). */
const CREDENTIAL =
  /^(password|password_?hash|hashed_?password|passcode|pin|otp|otp_?code|verification_?code|secret|token)$/i;

/** The link a child row keeps to the one parent it belongs to (`order_items.order_id`). */
export function childLink(parent: string): ContractField {
  return {
    name: `${parent[0]!.toLowerCase()}${parent.slice(1)}Id`,
    column: `${snake(parent)}_id`,
    type: 'ref',
    ref: parent,
    onDelete: 'cascade',
    nullable: false,
    unique: false,
    pii: false,
    serverOnly: false,
    staffOnly: false,
    notes: 'Parent row (belongs to one)',
  };
}

function junction(a: string, b: string): ContractEntity {
  const [x, y] = [a, b].sort();
  const ref = (n: string): ContractField => ({
    name: `${snake(n)}Id`,
    column: `${snake(n)}_id`,
    type: 'ref',
    ref: n,
    onDelete: 'cascade',
    nullable: false,
    unique: false,
    pii: false,
    serverOnly: false,
    staffOnly: false,
    notes: '',
  });
  return {
    name: `${x}${y}`,
    table: `${snake(x!)}_${tableName(y!)}`,
    kind: 'junction',
    description: `Links ${x} and ${y} (many-to-many)`,
    owner: { via: 'none', path: [] },
    fields: [ID, ref(x!), ref(y!)],
    uniques: [
      [
        { entity: `${x}${y}`, field: `${snake(x!)}Id` },
        { entity: `${x}${y}`, field: `${snake(y!)}Id` },
      ],
    ],
    checks: [],
    exclusions: [],
    softDelete: false,
    audit: false,
  };
}

const ADMIN = /\b(admin|administrator|owner|super)\b/i;
const STAFF =
  /\b(staff|manager|operator|moderator|agent|barber|employee|support|vendor|seller|host|provider)\b/i;
const GUEST = /\b(guest|visitor|anonymous|public)\b/i;

export function deriveRoles(spec: BuildSpecContent): ContractRole[] {
  return spec.roles.map((r) => ({
    name: r.name,
    from: r.name,
    auth: ADMIN.test(r.name)
      ? 'admin'
      : STAFF.test(r.name)
        ? 'staff'
        : GUEST.test(r.name)
          ? 'anonymous'
          : 'user',
  }));
}

export function authFor(target: ContractTarget, guestAllowed: boolean) {
  return {
    provider:
      target === 'supabase'
        ? 'Supabase Auth'
        : target === 'builtin'
          ? 'Built-in auth'
          : target === 'typescript'
            ? 'Better Auth'
            : target === 'laravel'
              ? 'Laravel Sanctum'
              : 'Managed auth provider',
    session: 'cookie' as const,
    guestAllowed,
  };
}
