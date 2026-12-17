# Production remediation (owner actions)

Nothing in this file has been run against production. Every step marked **destructive** needs a verified backup first (see [BACKUP-RESTORE.md](BACKUP-RESTORE.md)). Never paste secret values into tickets or chat.

## 1. Administrator password (QA SEC-01, critical)

Older builds shipped a fixed admin password in source, in the `.vercel` bundle and in old archives. This build has no password in code. The admin comes only from `ADMIN_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD`, once.

1. Sign in to production as the admin. Change the password from **Account → Account security**. This also signs out every other session.
2. If you cannot sign in, set a new strong password through the database: the `account` row with `providerId = 'credential'` for that user, hashed with Better Auth's `hashPassword`. Then delete that user's rows in `"session"`.
3. Delete old archives that contain the password: `artifacts/MAISON.zip`, `maison-project.zip`, and old `.vercel/output` copies. Delete them everywhere they were shared.
4. Review the `audit_log` table for admin actions you do not recognise.

## 2. Card numbers stored in plain text (QA SEC-02, critical) — destructive

The new code never reads or writes `profiles.card_number`. Remove the stored values:

1. **Backup or branch** the database and confirm the restore works.
2. Dry run, which only prints counts:
   `node scripts/purge-card-numbers.mjs --url "<prod url>" --confirm <dbname> --remote --backup-ref <backup id> --dry-run`
3. Real run: the same command without `--dry-run`. This nulls the column, then drops it, in one transaction.
4. `VACUUM (FULL) profiles;` so the old row versions are rewritten.
5. Old values still exist in point-in-time history and in backups. Shorten the Neon history window, or let it expire, after step 4. Then delete or expire older dumps according to your retention policy.
6. Assess whether a notification duty applies. PCI DSS treats a stored full PAN as an incident. Ask your payment provider or advisor.

The guards refuse to run when:
- `--confirm` does not equal the database name;
- the host is not local and `--remote --backup-ref` are missing.

`DATABASE_URL` is never read implicitly.
Evidence from the local copy: `evidence/final/pan-purge-copy.txt`. There were 40 rows before. After the run the column was gone, and a re-run was a no-op.

## 3. Legacy duplicate winners (QA AUC-01 / DB-10)

Migration 0005 flags every lot that had more than one `sale_results` row as `legacy_duplicate = true`. No row is deleted. On the local copy, 2 rows on 1 lot were flagged. For each flagged lot:

1. Decide which sale is the real one. Check the bid history, which is append-only and complete.
2. Set `legacy_duplicate = false` on that row only. The unique index allows exactly one.
3. Contact the other bidder if they received a winner email.

## 4. Media served from data URLs (QA DB-06 / SEC-09)

Unsafe legacy media were moved to `lots_media_quarantine`. On the copy that was 6 items. The lot pages now show the "photograph to come" placeholder. Images that fail validation are never served. Replace them by uploading real photographs through the admin form.

## 5. Environment checklist (QA OPS-05 / DB-08 / SEC-20)

Set the following variables:
- `DATABASE_URL`, `BETTER_AUTH_SECRET`, `PUBLIC_ORIGIN`, `CRON_SECRET`;
- either a per-minute scheduler on the two cron routes, or a long-running process with `SCHEDULER_INTERVAL_MS`.

Keep `MAIL_TRANSPORT` unset (disabled) until docs/MAIL.md §Provider is done. The server refuses to start without a database and without an auth secret.
