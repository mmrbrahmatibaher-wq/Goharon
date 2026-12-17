-- New registrations wait for the house. Existing accounts stay approved.
alter table profiles add column if not exists account_status text not null default 'approved';

do $$ begin
  alter table profiles
    add constraint profiles_account_status_chk
    check (account_status in ('pending', 'approved', 'rejected'));
exception when duplicate_object then null;
end $$;

-- A lot the desk has edited must not be overwritten when the catalogue is installed again.
alter table lots add column if not exists curated boolean not null default false;

-- Remember a removed catalogue id so the next install does not put it back.
create table if not exists lot_tombstones (
  id text primary key,
  retired_at timestamptz not null default now()
);

-- A published lot with no bids and no sale may be removed. History is never erased.
create or replace function goharon_lots_guard() returns trigger language plpgsql as $$
declare
  core_changed boolean;
  mode text;
begin
  if tg_op = 'DELETE' then
    if old.bid_count > 0 or exists (select 1 from sale_results s where s.lot_id = old.id) then
      raise exception 'lot % cannot be deleted; archive it instead', old.id using errcode = 'P0001';
    end if;
    return old;
  end if;
  mode := current_setting('goharon.lifecycle', true);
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
      if mode = 'extend-unsold'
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

  if old.finalized_at is null and (
       new.current_bid is distinct from old.current_bid
    or new.bid_count is distinct from old.bid_count
    or new.high_bidder_id is distinct from old.high_bidder_id
    or new.bid_seq is distinct from old.bid_seq
  ) then
    if mode is distinct from 'place-bid' then
      raise exception 'lot % price and bid history are written only by a bid', old.id using errcode = 'P0001';
    end if;
  end if;

  if old.bid_count > 0 and old.finalized_at is null and new.ends_at is distinct from old.ends_at then
    if new.ends_at > old.ends_at then
      if mode is distinct from 'place-bid' then
        raise exception 'lot % clock cannot be lengthened except by a late bid', old.id using errcode = 'P0001';
      end if;
    elsif mode is distinct from 'close-now' then
      raise exception 'lot % clock cannot be shortened once bidding has started', old.id using errcode = 'P0001';
    end if;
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
