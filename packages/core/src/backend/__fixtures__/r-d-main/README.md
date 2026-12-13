# Main's own Supabase migrations before R-D (test fixtures)

The r1 baselines that `main` generated before R-D, used by `compile/direct-columns-legacy.db.test.ts` as an
*existing database* to upgrade. They are not hand-written and not edited.

- Source: `teyboxv1/Go-Ship` at `0d8e043` (C3-D1 merge, tree `3dbebb42c3a9e7f2b9e382db744f43c8c79e786b`), a clean
  worktree.
- Command: `npx tsx scripts/backend-samples/emit.ts <out>`, then `<app>.migration.sql` copied as `<app>.r1.sql`.
- That emit was compared with an independent emit of the same tree: byte-identical for every pack.

SHA-256:

    5865e6fd6897bbe2f1f552108edd1f29398d009691a43d5386829700d5368f8e *clinic-typed.r1.sql
    2e1883c3e75f89466ce42cf2f70b9cd843e4fe2f0ddd6cab4ac4d3f6d151ac8d *facility-typed.r1.sql
    76d6261b1476fb718ec3ebbb96d3493b9cf6b7efd05b9aa6e35d77d09797f941 *workshop-typed.r1.sql
