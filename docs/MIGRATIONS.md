# Migrations

`npm run build` runs `scripts/migrate.mjs`, so a deploy applies them automatically. It applies every `migrations/000N_*.sql` that has not run yet to `DATABASE_URL`. Each file runs in one transaction and is recorded in `_migrations`. Local previews without `DATABASE_URL` apply the same files to PGLite at startup.

| File | What it does | Destructive? |
|---|---|---|
| 0001–0004 | Original schema: auth, lots/bids, house, registration. | – |
| 0005_integrity | Money columns become `bigint`. Adds `bid_seq` and the idempotency key, append-only bids, and the lots/sales guard triggers. Adds the one-active-sale-per-lot index, CHECK constraints (NOT VALID), outbox columns, the `media_assets` store, and quarantines unsafe legacy media. Flags legacy duplicate sales. | No. Rows are flagged or quarantined, never deleted. |
| 0006_provenance_labels | Labels existing images and authenticity honestly (AI illustration, unknown source, unverified). | No. Only labels change. |
| 0007_ops | DB-backed `rateLimit` table. Adds FKs (NOT VALID) for bids, lots, sales, watchlist and letters, plus indexes. Resets the theme to classic when the admin never chose one. | No. |

## Before a production deploy

1. Take a backup or a Neon branch. See [BACKUP-RESTORE.md](BACKUP-RESTORE.md).
2. Deploy. Migrations 0005–0007 apply on their own.
3. Read the report from `migrations/manual/validate.sql`. Its first part only lists rows; it changes nothing.
4. Once each listed row has been reviewed, validate the constraints one by one. `VALIDATE CONSTRAINT` only reads, and it fails without changing anything if a row still violates the rule. On the local legacy copy, all 13 constraints validated. Evidence: `evidence/final/legacy-constraints.txt`.

## Manual, guarded scripts (`migrations/manual/`, never run on deploy)

| Script | How to run | Notes |
|---|---|---|
| `validate.sql` | `psql "$URL" -f migrations/manual/validate.sql` | Lists violations. The VALIDATE statements are commented out, so you run them one by one. |
| `purge_card_numbers.sql` | Only through `node scripts/purge-card-numbers.mjs` | Destructive. See [REMEDIATION.md](REMEDIATION.md) §2. |

## Rollback

All three new migrations are additive. The safe rollback is to **redeploy the previous build and restore the pre-deploy backup or branch**. The old code ignores the new columns.

If you must undo the schema by hand on a copy:

```sql
-- 0007 (and the 0005 bids FK)
drop table if exists "rateLimit";
alter table bids drop constraint if exists bids_user_fk;
alter table lots drop constraint if exists lots_high_bidder_fk;
alter table sale_results drop constraint if exists sale_results_lot_fk, drop constraint if exists sale_results_user_fk;
alter table watchlist drop constraint if exists watchlist_user_fk;
alter table house_letters drop constraint if exists house_letters_user_fk;
-- 0005 guards (keep the data!)
drop trigger if exists bids_append_only on bids;
drop trigger if exists sales_guard on sale_results;
drop trigger if exists lots_guard on lots;
drop index if exists sale_results_one_per_lot;
delete from _migrations where name in ('0005_integrity.sql','0006_provenance_labels.sql','0007_ops.sql');
```

Do **not** drop the new columns or `media_assets` on production. They hold real data, such as uploaded photos and audit before/after states.
