# Main's own workshop migration before R-B (test fixture)

The r1 baseline that `main` generated before R-B, used by `compile/owner-helpers-upgrade.db.test.ts` as an *existing
database* to upgrade, and by `compile/owner-helpers.db.test.ts` as the "before" side of the access matrix. It is not
hand-written and not edited.

- Source: `teyboxv1/Go-Ship` at `2d4aa8b` (PR #24 merge, after R-C and R-D), a clean detached worktree.
- Command: `npx tsx scripts/backend-samples/emit.ts <out>`, then `workshop-typed.migration.sql` copied as
  `workshop-typed.r1.sql`.
- That emit was compared with an independent emit of the R-C head merged at `bb63ffd`: byte-identical for every
  Supabase pack.

SHA-256:

    d59610900ac615405f22a4d89f284fc49295be86c8094dd6be293fc7e077378d *workshop-typed.r1.sql
