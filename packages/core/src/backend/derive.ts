import type {
  BuildSpecContent,
  ContractEntity,
  ContractField,
  ContractRole,
  ContractTarget,
  Policy,
} from '@go-ship/schemas';
import { fieldFromSpec } from './field-types';
import { snake, tableName } from './names';

const ID: ContractField = {
  name: 'id',
  column: 'id',
  type: 'uuid',
  nullable: false,
  unique: true,
  pii: false,
  serverOnly: true,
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
      owner: { via: 'none', path: '' },
      fields,
      uniques: [],
      checks: [],
      exclusions: [],
      softDelete: false,
      audit: true,
    };
  });
  for (const { parent, child } of children) {
    const c = entities.find((x) => x.name === child);
    if (!c || c.fields.some((f) => f.type === 'ref' && f.ref === parent)) continue;
    c.fields.splice(1, 0, {
      name: `${parent[0]!.toLowerCase()}${parent.slice(1)}Id`,
      column: `${snake(parent)}_id`,
      type: 'ref',
      ref: parent,
      onDelete: 'cascade',
      nullable: false,
      unique: false,
      pii: false,
      serverOnly: false,
      notes: 'Parent row (belongs to one)',
    });
  }
  const seen = new Set<string>();
  return [...entities, ...junctions.filter((j) => !seen.has(j.table) && seen.add(j.table))];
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
    notes: '',
  });
  return {
    name: `${x}${y}`,
    table: `${snake(x!)}_${tableName(y!)}`,
    kind: 'junction',
    description: `Links ${x} and ${y} (many-to-many)`,
    owner: { via: 'none', path: '' },
    fields: [ID, ref(x!), ref(y!)],
    uniques: [[`${snake(x!)}_id`, `${snake(y!)}_id`]],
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

/**
 * Baseline access, deny by default: staff and admins see everything; signed-in users see public
 * catalog rows and only their own records; anonymous users read public rows only.
 * Junction and internal tables follow their parents and are never public.
 */
export function derivePolicies(entities: ContractEntity[], roles: ContractRole[]): Policy[] {
  const out: Policy[] = [];
  for (const e of entities.filter((x) => x.kind === 'core' || x.kind === 'lookup')) {
    // Tenant rows (a shop's listings) are a public catalog for buyers; only staff of the tenant manage them.
    const owned = e.owner.via === 'self' || e.owner.via === 'relation';
    for (const r of roles) {
      if (r.auth === 'admin' || r.auth === 'staff') {
        const cond = r.auth === 'staff' && e.owner.via === 'tenant' ? 'tenant' : 'all';
        for (const action of ['read', 'create', 'update', 'delete'] as const)
          out.push({ entity: e.name, action, role: r.name, condition: cond });
      } else if (r.auth === 'user') {
        out.push({
          entity: e.name,
          action: 'read',
          role: r.name,
          condition: owned ? 'own' : 'all',
        });
        if (owned) {
          out.push({ entity: e.name, action: 'create', role: r.name, condition: 'own' });
          out.push({ entity: e.name, action: 'update', role: r.name, condition: 'own' });
        }
      } else if (!owned) {
        out.push({ entity: e.name, action: 'read', role: r.name, condition: 'all' });
      }
    }
  }
  return out;
}

export function authFor(target: ContractTarget, guestAllowed: boolean) {
  return {
    provider:
      target === 'supabase'
        ? 'Supabase Auth'
        : target === 'builtin'
          ? 'Built-in auth'
          : 'Managed auth provider',
    session: 'cookie' as const,
    guestAllowed,
  };
}
