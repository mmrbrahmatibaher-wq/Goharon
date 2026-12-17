-- MANUAL, DESTRUCTIVE — NOT applied by scripts/migrate.mjs or the PGLite
-- fallback (this folder is not globbed). Run it ONLY through
-- scripts/purge-card-numbers.mjs, which refuses to run unless the operator
-- names the target database explicitly. Read docs/REMEDIATION.md §2 first.
--
-- Removes the plaintext primary account numbers (PAN) that the old
-- registration form stored in profiles.card_number (QA C2). The application
-- no longer reads or writes this column, so this is safe to run at any time
-- after the new code is deployed.
begin;
update profiles set card_number = null where card_number is not null;
alter table profiles drop column if exists card_number;
commit;
-- Afterwards: VACUUM (FULL) profiles; so the old tuple versions are rewritten,
-- and shorten/expire point-in-time-restore history that still contains them
-- (Neon: reduce the history retention window, then restore it).
