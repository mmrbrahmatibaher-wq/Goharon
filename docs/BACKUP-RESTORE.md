# Backup, PITR and restore drill (QA DB-07)

This needs owner access to the Neon/Vercel project. It was not run from this local copy.

## Targets (proposed)
- **RPO** (data you can afford to lose): 5 minutes or less, via point-in-time restore.
- **RTO** (time to restore service): 1 hour or less.

## Continuous
1. Neon → Project → Settings → **History retention**: at least 7 days. This enables PITR.
2. Before every deploy that contains migrations, create a Neon **branch**, named for example `pre-deploy-YYYYMMDD`.

## Daily logical dump (encrypted, off-site)
```bash
pg_dump --format=custom --no-owner "$DATABASE_URL" \
  | gpg --symmetric --cipher-algo AES256 -o goharon-$(date +%F).dump.gpg
```
- Store the dump outside Neon, in a different account or region.
- Keep 30 daily dumps and 12 monthly dumps.
- Do not keep dumps from before the PAN purge longer than you must (see REMEDIATION §2).

## Restore drill (monthly)
1. Create a Neon branch from a point in time, or restore a dump into a scratch database:
   `gpg -d file.dump.gpg | pg_restore --no-owner -d "$SCRATCH_URL"`.
2. Point a preview deployment at it, using `DATABASE_URL` and `MAIL_TRANSPORT=disabled`.
3. Check the following:
   - row counts for lots, bids and sale_results;
   - one active sale per lot (`select lot_id from sale_results where not legacy_duplicate group by 1 having count(*)>1` returns no rows);
   - an admin can sign in;
   - a lot page renders.
4. Record how long the restore took. That is your measured RTO.

A logical round-trip that does not need Neon can be run from this repo:

```bash
node scripts/restore-drill.mjs
```

It applies every migration to a throwaway database, dumps that data directory, loads the dump into a second database, and checks the planted audit row is still there. Neon PITR itself stays an owner console setting (history retention of at least 7 days).

The local copy used for this delivery was restored from `pg/legacy.sql` into `goharon_legacy` the same way. Migrations 0005–0007 then applied cleanly (`evidence/final/legacy-constraints.txt`).
