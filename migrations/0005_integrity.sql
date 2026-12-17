-- 0005 — auction integrity, provenance, mail outbox, media store (QA Nov 7).
--
-- NON-DESTRUCTIVE by design: this file runs automatically on deploy
-- (scripts/migrate.mjs) and on the local PGLite fallback. It never deletes or
-- rewrites user rows. New CHECK / FK constraints are added NOT VALID so legacy
-- rows that predate them do not block the deploy; they are enforced for every
-- new INSERT/UPDATE. Validate them later with migrations/manual/validate.sql.
-- The card-number purge is deliberately NOT here: see
-- migrations/manual/purge_card_numbers.sql + docs/REMEDIATION.md.

-- ── Columns that used to be added at runtime by ensureSchema() (QA M13) ──
alter table lots add column if not exists video text;
alter table lots add column if not exists model text;
alter table lots add column if not exists billboard boolean not null default false;
alter table lots add column if not exists award_voided boolean not null default false;
alter table house_letters add column if not exists attempts integer not null default 0;
create table if not exists house_settings (
  id text primary key,
  theme text not null default 'classic',
  chosen boolean not null default false
);
alter table house_settings add column if not exists chosen boolean not null default false;
insert into house_settings (id, theme) values ('house', 'classic') on conflict (id) do nothing;

-- ── Money: one cap for everything, wide enough column (QA M2) ──
-- Cap = US$50,000,000 = 5,000,000,000 cents (> int4 max), so widen to bigint.
alter table lots alter column starting_price type bigint;
alter table lots alter column min_increment type bigint;
alter table lots alter column reserve_price type bigint;
alter table lots alter column estimate_low type bigint;
alter table lots alter column estimate_high type bigint;
alter table lots alter column current_bid type bigint;
alter table bids alter column amount type bigint;
alter table sale_results alter column amount type bigint;

-- ── Lifecycle state machine (QA C3/C4) ──
-- draft → scheduled(upcoming) → live → ended → finalized(sold|unsold)
--   finalized → relisted (new lot id, relisted_from) | archived (soft)
alter table lots add column if not exists finalized_at timestamptz;
alter table lots add column if not exists outcome text;
alter table lots add column if not exists archived_at timestamptz;
alter table lots add column if not exists relisted_from text;
alter table lots add column if not exists relisted_to text;
alter table lots add column if not exists extend_count integer not null default 0;
alter table lots add column if not exists snipe_extensions integer not null default 0;
alter table lots add column if not exists bid_seq bigint not null default 0;
alter table lots add column if not exists updated_at timestamptz not null default now();

-- ── Provenance / honesty fields (QA H5, §4-a) ──
alter table lots add column if not exists authenticity_status text not null default 'unverified';
alter table lots add column if not exists image_kind text not null default 'unknown_source';
alter table lots add column if not exists image_credit text;
alter table lots add column if not exists image_license text;
alter table lots add column if not exists image_source_url text;
alter table lots add column if not exists model_kind text;
alter table lots add column if not exists verified_by text;
alter table lots add column if not exists verified_at timestamptz;
alter table lots add column if not exists verification_note text;

-- ── Bids: stable order + idempotency (QA M5, L-replay) ──
alter table bids add column if not exists seq bigint;
alter table bids add column if not exists idempotency_key text;
alter table bids alter column created_at set default clock_timestamp();
create unique index if not exists bids_user_idem_idx on bids (user_id, idempotency_key) where idempotency_key is not null;
create index if not exists bids_lot_seq_idx on bids (lot_id, seq desc nulls last, created_at desc, id desc);

-- ── Sale results: exactly one active sale per lot (QA C4) ──
alter table sale_results add column if not exists legacy_duplicate boolean not null default false;
alter table sale_results add column if not exists created_at timestamptz not null default now();
-- Pre-existing duplicates (old extend reused lot ids; old edit bug made two
-- winners) are FLAGGED, not deleted, so the unique index can be built. They
-- need a human decision: see docs/REMEDIATION.md §3.
update sale_results r set legacy_duplicate = true
 where exists (select 1 from sale_results o where o.lot_id = r.lot_id and o.id <> r.id)
   and r.legacy_duplicate = false;
create unique index if not exists sale_results_one_per_lot on sale_results (lot_id) where legacy_duplicate = false;

-- ── History must never be lost: no cascades from lots (QA C3, #5, #9) ──
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'bids_lot_id_fkey') then
    alter table bids drop constraint bids_lot_id_fkey;
  end if;
  alter table bids add constraint bids_lot_id_fkey foreign key (lot_id) references lots(id) on delete restrict;
  if exists (select 1 from pg_constraint where conname = 'settlement_intents_lot_id_fkey') then
    alter table settlement_intents drop constraint settlement_intents_lot_id_fkey;
  end if;
  alter table settlement_intents add constraint settlement_intents_lot_id_fkey foreign key (lot_id) references lots(id) on delete restrict;
end $$;

-- ── Quarantine unsafe legacy media values (QA M8) ──
-- The old form accepted any string (javascript:, data:text/html, arbitrary
-- hosts). Such values are MOVED, not deleted: the original text is kept in
-- lots_media_quarantine and the lot shows the "sale photograph missing"
-- placeholder until the admin uploads a real photo.
create table if not exists lots_media_quarantine (
  id bigserial primary key,
  lot_id text not null,
  field text not null,
  original text not null,
  quarantined_at timestamptz not null default now()
);
insert into lots_media_quarantine (lot_id, field, original)
  select id, 'image', image from lots
   where not (image ~ '^/(maison|media|reference|models)/[A-Za-z0-9._/-]+$'
          or image ~ '^data:image/(jpeg|png|webp);base64,'
          or image ~ '^https://[A-Za-z0-9.-]+/[^\s"<>]*$');
insert into lots_media_quarantine (lot_id, field, original)
  select id, 'video', video from lots
   where video is not null and not (video ~ '^/media/[A-Za-z0-9._/-]+$' or video ~ '^data:video/(mp4|webm|quicktime);base64,');
insert into lots_media_quarantine (lot_id, field, original)
  select id, 'model', model from lots
   where model is not null and not (model ~ '^/(media|models)/[A-Za-z0-9._/-]+$'
          or model ~ '^data:(model/gltf-binary|model/gltf\+json|application/octet-stream);base64,');
insert into lots_media_quarantine (lot_id, field, original)
  select id, 'gallery', gallery from lots
   where gallery ~* '(javascript:|data:text|vbscript:|"http://)';
update lots set image = '/reference/missing-photo.svg', image_kind = 'missing'
 where id in (select lot_id from lots_media_quarantine where field = 'image')
   and image not like '/reference/%';
update lots set video = null where id in (select lot_id from lots_media_quarantine where field = 'video');
update lots set model = null where id in (select lot_id from lots_media_quarantine where field = 'model');
update lots set gallery = '[]' where id in (select lot_id from lots_media_quarantine where field = 'gallery');

-- ── CHECK constraints, NOT VALID (enforced for new writes) (QA #10) ──
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'lots_money_chk') then
    alter table lots add constraint lots_money_chk check (
      starting_price > 0 and starting_price <= 5000000000
      and min_increment > 0 and min_increment <= 5000000000
      and (reserve_price is null or (reserve_price >= starting_price and reserve_price <= 5000000000))
      and (current_bid is null or (current_bid > 0 and current_bid <= 5000000000))
      and (estimate_low is null or estimate_low >= 0)
      and (estimate_high is null or estimate_high >= 0)
      and buyer_premium_bps between 0 and 3000
      and bid_count >= 0
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lots_window_chk') then
    alter table lots add constraint lots_window_chk check (ends_at > starts_at) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lots_state_chk') then
    alter table lots add constraint lots_state_chk check (
      status in ('draft', 'published', 'archived')
      and (outcome is null or outcome in ('sold', 'unsold'))
      and (outcome is null or finalized_at is not null)
      and authenticity_status in ('unverified', 'documents_received', 'verified', 'reference_only')
      and image_kind in ('owner_photo', 'ai_illustration', 'unknown_source', 'reference', 'missing')
      and (model_kind is null or model_kind in ('exact_scan', 'illustrative'))
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lots_media_chk') then
    -- Only same-origin paths may be stored for media. Legacy rows created by
    -- the old admin form hold base64 data: URLs; those are tolerated ONLY for
    -- image/video/model MIME types (never text/html or javascript:; legacy https:// images are tolerated for update-safety but are blocked from rendering by the CSP), so a
    -- later status update on a legacy lot cannot fail. New writes from the app
    -- only ever store /media/<id> paths (see media.server.ts).
    alter table lots add constraint lots_media_chk check (
      (image ~ '^/(maison|media|reference|models)/[A-Za-z0-9._/-]+$'
        or image ~ '^data:image/(jpeg|png|webp);base64,'
        or image ~ '^https://[A-Za-z0-9.-]+/[^\s"<>]*$')
      and (video is null or video ~ '^/media/[A-Za-z0-9._/-]+$'
        or video ~ '^data:video/(mp4|webm|quicktime);base64,')
      and (model is null or model ~ '^/(media|models)/[A-Za-z0-9._/-]+$'
        or model ~ '^data:(model/gltf-binary|model/gltf\+json|application/octet-stream);base64,')
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'bids_amount_chk') then
    alter table bids add constraint bids_amount_chk check (amount > 0 and amount <= 5000000000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'bids_user_fk') then
    alter table bids add constraint bids_user_fk foreign key (user_id) references "user"(id) on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sale_amount_chk') then
    alter table sale_results add constraint sale_amount_chk check (amount > 0) not valid;
  end if;
end $$;

-- ── Guards in the database itself, so no code path can rewrite history ──
create or replace function goharon_bids_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'bid history is append-only (% on bid %)', tg_op, old.id using errcode = 'P0001';
end $$;
drop trigger if exists bids_append_only on bids;
create trigger bids_append_only before update or delete on bids
  for each row execute function goharon_bids_append_only();

create or replace function goharon_sales_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'sale records are permanent (sale %)', old.id using errcode = 'P0001';
  end if;
  if new.lot_id is distinct from old.lot_id or new.user_id is distinct from old.user_id
     or new.amount is distinct from old.amount or new.ended_at is distinct from old.ended_at then
    raise exception 'sale % is immutable', old.id using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists sales_guard on sale_results;
create trigger sales_guard before update or delete on sale_results
  for each row execute function goharon_sales_guard();

create or replace function goharon_lots_guard() returns trigger language plpgsql as $$
declare
  core_changed boolean;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' or old.bid_count > 0 then
      raise exception 'lot % cannot be deleted; archive it instead', old.id using errcode = 'P0001';
    end if;
    return old;
  end if;
  core_changed := new.starts_at is distinct from old.starts_at
    or new.ends_at is distinct from old.ends_at
    or new.current_bid is distinct from old.current_bid
    or new.bid_count is distinct from old.bid_count
    or new.high_bidder_id is distinct from old.high_bidder_id
    or new.starting_price is distinct from old.starting_price
    or new.min_increment is distinct from old.min_increment
    or new.reserve_price is distinct from old.reserve_price;
  if old.finalized_at is not null then
    if core_changed or new.outcome is distinct from old.outcome or new.finalized_at is distinct from old.finalized_at then
      -- The single allowed exception: re-opening an UNSOLD lot that never had a bid.
      if current_setting('goharon.lifecycle', true) = 'extend-unsold'
         and old.outcome = 'unsold' and old.bid_count = 0 and new.bid_count = 0
         and new.current_bid is null and new.high_bidder_id is null
         and not exists (select 1 from sale_results s where s.lot_id = old.id) then
        return new;
      end if;
      raise exception 'lot % is finalized; its sale record is immutable', old.id using errcode = 'P0001';
    end if;
  elsif old.status = 'published' and old.ends_at <= now() and core_changed then
    raise exception 'lot % has ended; times and prices are locked', old.id using errcode = 'P0001';
  end if;
  if old.bid_count > 0 and old.finalized_at is null and (
       new.starting_price is distinct from old.starting_price
    or new.min_increment is distinct from old.min_increment
    or new.reserve_price is distinct from old.reserve_price
    or new.starts_at is distinct from old.starts_at) then
    raise exception 'lot % has bids; opening price, increment, reserve and start are locked', old.id using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists lots_guard on lots;
create trigger lots_guard before update or delete on lots
  for each row execute function goharon_lots_guard();

-- ── Backfill lifecycle state for lots that already ended ──
-- Lots with a recorded sale are finalized as sold (their sale is the record).
-- Lots that ended with no qualifying winner are finalized unsold. Lots that
-- ended WITH a qualifying winner but no sale row yet stay un-finalized so the
-- new atomic finalizer records them exactly once.
update lots l set finalized_at = l.ends_at, outcome = 'sold'
 where l.finalized_at is null and l.status = 'published' and l.ends_at <= now()
   and exists (select 1 from sale_results s where s.lot_id = l.id);
update lots l set finalized_at = l.ends_at, outcome = 'unsold'
 where l.finalized_at is null and l.status = 'published' and l.ends_at <= now()
   and not exists (select 1 from sale_results s where s.lot_id = l.id)
   and not (l.high_bidder_id is not null and l.current_bid is not null
            and coalesce(l.award_voided, false) = false
            and (l.reserve_price is null or l.current_bid >= l.reserve_price));
update lots l set bid_seq = coalesce((select count(*) from bids b where b.lot_id = l.id), 0) where l.bid_seq = 0;

create index if not exists lots_public_idx on lots (status, archived_at, ends_at);
create index if not exists lots_finalize_idx on lots (ends_at) where finalized_at is null and status = 'published';

-- ── Mail outbox (QA H2/H3, §4-c) ──
alter table house_letters add column if not exists kind text not null default 'win';
alter table house_letters add column if not exists next_attempt_at timestamptz not null default now();
alter table house_letters add column if not exists locked_until timestamptz;
alter table house_letters add column if not exists provider_id text;
update house_letters set kind = 'welcome' where sale_id like 'welcome-%' and kind <> 'welcome';
create index if not exists house_letters_due_idx on house_letters (status, next_attempt_at);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'house_letters_status_chk') then
    alter table house_letters add constraint house_letters_status_chk
      check (status in ('pending', 'sending', 'sent', 'failed')) not valid;
  end if;
end $$;

-- ── Media store: validated uploads served from /media/<id> (QA H4, M8) ──
create table if not exists media_assets (
  id text primary key,
  kind text not null check (kind in ('image', 'video', 'model')),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'model/gltf-binary')),
  bytes integer not null check (bytes > 0 and bytes <= 8000000),
  sha256 text not null,
  width integer,
  height integer,
  data bytea not null,
  license text,
  credit text,
  source_url text,
  provenance text not null default 'owner_upload' check (provenance in ('owner_upload', 'reference', 'illustrative')),
  is_exact_scan boolean not null default false,
  uploaded_by text not null,
  created_at timestamptz not null default now()
);
create index if not exists media_assets_sha_idx on media_assets (sha256);

-- ── Audit: keep before/after for lifecycle actions ──
alter table audit_log add column if not exists before_state text;
alter table audit_log add column if not exists after_state text;
