-- 0007: operational hardening (QA DB-02, DB-09, SEC-12, FE-11).
-- Additive and idempotent. Rollback: see docs/MIGRATIONS.md.

-- Shared rate-limit store for Better Auth (storage: "database").
create table if not exists "rateLimit" (
  "id" text primary key,
  "key" text not null unique,
  "count" integer not null,
  "lastRequest" bigint not null
);

-- Remaining user references (RESTRICT, NOT VALID so legacy orphans do not
-- block the migration; validate after reviewing migrations/manual/validate.sql).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sale_results_user_fk') then
    alter table sale_results add constraint sale_results_user_fk foreign key (user_id) references "user"(id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sale_results_lot_fk') then
    alter table sale_results add constraint sale_results_lot_fk foreign key (lot_id) references lots(id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lots_high_bidder_fk') then
    alter table lots add constraint lots_high_bidder_fk foreign key (high_bidder_id) references "user"(id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'watchlist_user_fk') then
    alter table watchlist add constraint watchlist_user_fk foreign key (user_id) references "user"(id) on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'house_letters_user_fk') then
    alter table house_letters add constraint house_letters_user_fk foreign key (user_id) references "user"(id) on delete restrict not valid;
  end if;
end $$;

create index if not exists lots_public_idx on lots (status, ends_at) where archived_at is null;
create index if not exists bids_user_idx on bids (user_id, created_at desc);
create index if not exists house_letters_due_idx on house_letters (status, next_attempt_at);

-- FE-11: the Christmas theme was forced at runtime by ensureSchema, not chosen
-- by an administrator. Restore the classic look unless an admin picked a theme.
update house_settings set theme = 'classic' where theme = 'christmas' and coalesce(chosen, false) = false;
