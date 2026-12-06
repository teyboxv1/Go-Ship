# C2 checkpoint B — grant derivation and validation

Branch `c2-grants`, starting from `fdc57f7` (C2-A). Scope: derivation and validation only. C2-B activates nothing. C0/C1 holds, generated permissions and packs stay authoritative until C2-C.

## 1. Where it lives

- **`grantReport(c)`** is pure and computed on demand. It is never stored and never merged into `c.validation`, so it cannot change a hold, a pack or a blocked list. It returns:
  - `findings`: one per check, each `ok` / `judgment` / `failed`;
  - `grants`: each grant assessed on separate axes;
  - `operations`: a preview of what grants would hold.
- **Derivation** (`refreshGrants`, run in validation) builds the contract's `grants` in this order, deduplicated by id:
  1. grants that are not derived (draft or decision);
  2. policy grants;
  3. junction-read grants;
  4. held scoped needs;
  5. containment suggestions;
  6. carry-forward of earlier confirmations.

## 2. Four separate axes

| Axis | Values | Decided by |
| --- | --- | --- |
| Status | `proposed` · `unresolved` · `confirmed` | `statusIn(c, g)`. `confirmed` only when the confirmation's semantics hash and structural context both match. |
| Enforceable | `true` / `false` + `gaps[]` | Path, condition, membership-role and field-enforceability checks on the chosen transport. |
| Critical | `true` / `false` + `criticalBecause[]` | Structure only (§5). |
| Coverage, per requirement | `confirmed-enforceable` > `confirmed-unenforceable` > `proposed` > `unresolved` > `missing` | The best grant that covers the requirement alone. |

Confirmation is not proof of enforcement. A confirmed grant with a precondition, an unsupported condition, a membership role, or role-dependent fields on a direct Supabase table counts as `confirmed-unenforceable`, and it holds the operation.

## 3. Derivation rules

- **Draft permissions** become `draft` grants (C2-A).
  - Only the fixed tokens `anyone` and `signed-in`, or an exact app role name, map to a principal.
  - If an app role is literally named `anyone` or `signed-in`, the line is ambiguous: the grant is `unresolved` and "Go Ship assumes neither".
- **Policy grants** (C0/C1 containment) are always `proposed` and carry explicit field lists:
  - reads: the readable fields;
  - writes: only the fields that the role's operations write.
  - They are never `all-allowed` derived from an RLS policy, which resolves C2-A issue 4.
  - An app role named `anon` is ambiguous with the database role, so its grant is `unresolved`.
- **Containment suggestions** (`source: containment`) cover C0 held needs. They are always `unresolved` and carry the hold sentence as their reason. C0 may suggest access but never confirms it.
  - Their scope is `all`.
  - Where the tenant path is ambiguous, the scope is `member` with an empty path, which fails `grant-path` until someone resolves it.
- **Scoped needs of held operations** are also unresolved containment suggestions, with ref suffix `(held)`. One example is `assignReviewer`'s Assignment create.
- **Junction reads** (`(junction)`) are `policy` proposals.
- **Never used for access:** role name, role level (`ContractRole.auth`), staff classification, and missing PII flags. §8 tests this behaviourally.

## 4. Validation decision matrix

| Check | `ok` | `judgment` | `failed` |
| --- | --- | --- | --- |
| `op-grant` | Every non-optional requirement of every caller is `confirmed-enforceable`. | The best coverage is `proposed`, or `confirmed-unenforceable` with its gaps. | `unresolved` or `missing`. A near-miss names the grant and the fields it lacks. |
| `grant-path` (own) | The path ends at the user: a ref to the account table, the owner column of a `self`-owned table, or `X.id` where X is owned (recursion up to depth 3). | — | Empty path; a hop on the wrong table; a non-link hop; a ref to a table that is not a user; a uuid not declared as the owner column; an anonymous principal. |
| `grant-path` (member) | `scope.tenant` equals the app's single tenant table and the last hop links to it. An empty path is allowed only on the tenant table itself. | — | No single tenant table; the wrong tenant named; the path stops short; an anonymous principal; a `memberRole` that is not an exact app role. |
| Membership role | — | An exact app role is checked but not enforceable: `tenant_members(tenant_id, user_id)` stores no role. | Unknown role. |
| `grant-widen` | Not critical, or confirmed. | A critical grant that is `proposed`. | A critical grant that is `unresolved`. |
| `grant-overlap` | No overlap. | A wider unsliced `all` grant makes a narrower one moot; two grants on the same rows add up their fields. | A `none` grant next to a live grant (it denies nothing under OR). |
| `field-enforceable` | TypeScript and Laravel runtimes; or Supabase where every grant on the same (table, action, database role) allows the same fields. | — | Supabase direct table access with role-dependent field sets; a listed write of a server-controlled field (id, owner column, `serverOnly`, `derived`) or of a state field outside an update. |
| `grant-condition` | Typed literals matching the field type. Text values are 1–200 characters with no control characters; enum and state values must be in range. | A precondition: valid, but not enforceable until C3. | `unsupported`, a wrong type, an out-of-range value, a field on another table. These never count as satisfied. |
| Duplicate | — | The same meaning proposed by the draft and by a policy; it is kept once. | — |
| Unused grant | — | A grant that no operation needs. The read-back after an own-row create does not count as unused. | — |

## 5. Criticality (structure only)

A grant is critical when it reaches any of the following:

- owned rows (`self` or `relation`);
- tenant rows;
- pii, `staffOnly` or money fields, counted only if the grant can actually reach them;
- a table marked critical.

It is also critical in these cases:

- an `all` scope for anyone or for every signed-in user. Missing flags do not make a table safe ("cannot know which fields are private");
- a write by a broad principal;
- an own path that goes through a user other than the row's owner (cross-owner).

## 6. Effective permissions (grants combine with OR)

For each caller (every app role, any signed-in user, and anonymous) and each (table, action), the effective permission is the union of every grant that applies to that caller. The caller's role grants, the signed-in grants and the anyone grants all apply. A signed-in grant never applies to a signed-out visitor.

- **Moot:** an unsliced `all` grant makes a narrower grant for the same caller moot. If the table is critical, this is reported as a judgment.
- **Union of fields:** two grants on the same rows allow the union of their fields, and that union is reported. This is why `op-grant` asks for a single grant that covers all the written fields: it never stitches fields together from different grants.
- **`none` conflict:** a `none` grant next to any live grant is `failed`, because OR cannot deny anything.
- **Supabase:** anyone grants act as both `anon` and `authenticated`. That is why field sets are compared per database role.

## 7. Operations today (11 samples)

No grant is confirmed today, so every operation that a caller can call is `held` under grants. The three internal jobs need no grant. `heldToday` is exactly C0's `heldOperations`.

- Held today and held under grants:
  - `barber` — `confirmAppointment`
  - `perfume` — `getSalesTotals`
  - `marketplace` — `browseListings`
  - `clinic` — `finishVisit`
  - `review` — `assignReviewer`, `decideManuscript`, `listAssigned`
  - every operation of `huddle`, `workflow` and `grove`
- Their requirements are covered only by `unresolved` containment suggestions.

**`assignReviewer`** has two requirements:

- `primary create Assignment (manuscript, dueAt)`;
- `secondary update Manuscript (status)`.

Both are `unresolved` today. Confirming only the Assignment grant leaves the Manuscript requirement `unresolved`. Even with both confirmed and enforceable, the operation stays `held`, because the generated code does not perform the second write yet and secondary writes are enforced from C2-C.

## 8. Resolution of the C2-A open issues

1. **Member path through `via`.** Resolved: `grant-path` requires `scope.tenant` to be the app's tenant table and the path to end at it.
2. **`memberRole`.** Resolved: an exact app role or nothing. An open member role is acceptable, because it means any member. A named role is checked but not enforceable until membership roles are stored.
3. **Overlapping proposals.** Resolved: duplicates, moot grants, field unions and `none` conflicts are reported (§6).
4. **Policy fields.** Resolved: policy grants carry explicit field lists, never unrestricted fields derived from RLS.
5. **Carried-forward decisions.** Resolved: `carryForward` copies a confirmation only when all of these hold:
   - it is trustworthy: `by` is non-empty, its revision is not later than the previous revision, and its choice is `yes` or `narrowed`;
   - the grant id (semantic hash) is the same;
   - the structural context hash (`grantContext`: tables, fields, types, flags, machines, tenant and role) is unchanged.

   A decision grant whose context changed is reopened as `unresolved`. C0/C1 answers are never treated as decisions.
6. **Text literals.** Resolved: `sqlLiteral` writes strings as `convert_from('\x<hex>'::bytea, 'UTF8')`, so only hex digits reach the SQL. Numbers must be finite, and booleans are `true`/`false`. A PostgreSQL test checks hostile strings: quotes, `$$`, comments, `;`, backslashes and Unicode.
7. **Real AI drafts.** Still open and unverified. No paid AI call was made.

## 9. Tests

- **`t-grant-1.test.ts`:**
  - holds are unchanged;
  - confirmation makes an operation executable;
  - a missing grant, and a near-miss with the fields it lacks;
  - a signed-in grant never serves a signed-out visitor;
  - `placeOrder` needs Order, OrderItem and Address;
  - a precondition gives `confirmed-unenforceable`;
  - `assignReviewer` needs both grants and stays held.
- **`paths.test.ts`:**
  - own paths: the owner column, through a parent, cross-owner, an undeclared uuid, a non-user table, signed-out callers;
  - member paths: a valid chain, a short path, the wrong tenant, no tenant;
  - membership roles.
- **`validators.test.ts`:**
  - forbidden fields;
  - clinic on Supabase vs TypeScript;
  - critical widening, the `none` conflict, field union, unknown sensitive fields.
- **`condition-safety.db.test.ts`:** on PostgreSQL 16 in CI, typed slices are accepted, unsupported conditions and preconditions are never enforceable, and hostile strings stay inert.
- **`carry.test.ts`:** trustworthy provenance, unchanged hashes, and decisions reopened when their context changes.
- **`implicit-privilege.test.ts`:**
  - all four role levels across the 11 samples;
  - clearing every flag never makes a grant less critical;
  - roles named Admin, Staff, Guest, Superuser or Owner map exactly, and lowercase variants stay unresolved;
  - token collisions.
- **`metamorphic.test.ts` (T-META-1):** after renaming roles and tables, the whole `grantReport` (positions only) is identical.

## 10. Remaining risks (for C2-C onwards)

- The quality of real AI proposals has not been measured; it needs an authorized paid test.
- Status writes and secondary writes must go through RPC in C2-C, and `assignReviewer` stays held until then.
- Membership roles cannot be enforced until a role column exists on `tenant_members`.
- Historical rows read as v3 get only policy and containment grants, never draft grants. An old project needs a new draft revision to get draft proposals.
