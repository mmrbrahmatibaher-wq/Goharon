-- 0011: four homepage billboard slots, bidder address, and sale fulfillment.
-- Card numbers are never stored in full: only the last four digits, if given.

alter table lots add column if not exists billboard_slot smallint;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'lots_billboard_slot_chk') then
    alter table lots add constraint lots_billboard_slot_chk
      check (billboard_slot is null or billboard_slot between 1 and 4);
  end if;
end $$;

create unique index if not exists lots_billboard_slot_uq
  on lots (billboard_slot)
  where billboard_slot is not null and archived_at is null;

alter table profiles add column if not exists country text;
alter table profiles add column if not exists address text;
alter table profiles add column if not exists card_last4 text;

alter table sale_results add column if not exists fulfillment text not null default 'awaiting_payment';

update sale_results set fulfillment = 'forfeited' where forfeited_at is not null and fulfillment is distinct from 'forfeited';
update sale_results set fulfillment = 'paid' where paid_at is not null and forfeited_at is null and fulfillment = 'awaiting_payment';
