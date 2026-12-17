-- Sandbox settlement. No card number column exists: only a brand and last four
-- digits of a published test number, after the server has accepted it.
-- A sale is marked paid only by the sandbox service, in the same transaction
-- as a success row. Nothing here calls a bank or a payment provider.

create table if not exists sandbox_payments (
  id text primary key,
  sale_id text not null references sale_results(id),
  user_id text not null references "user"(id),
  status text not null,
  method text not null,
  billing_country text not null,
  shipping_country text,
  suggested_country text,
  suggestion_source text,
  merchant_country text not null,
  currency text not null,
  amount_cents integer not null,
  display_amount integer not null,
  idempotency_key text not null unique,
  brand text,
  last4 text,
  payer_label text,
  failure_reason text,
  resolve_at timestamptz,
  resolve_to text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz
);

create index if not exists sandbox_payments_sale_idx on sandbox_payments (sale_id, created_at desc);
create index if not exists sandbox_payments_user_idx on sandbox_payments (user_id, created_at desc);
create index if not exists sandbox_payments_recent_idx on sandbox_payments (created_at desc);

create unique index if not exists sandbox_payments_one_success
  on sandbox_payments (sale_id)
  where status = 'success';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sandbox_payments_status_chk') then
    alter table sandbox_payments add constraint sandbox_payments_status_chk
      check (status in ('pending', 'success', 'failed', 'cancelled', 'refunded'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sandbox_payments_resolve_chk') then
    alter table sandbox_payments add constraint sandbox_payments_resolve_chk
      check (resolve_to is null or resolve_to in ('success', 'failed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sandbox_payments_last4_chk') then
    alter table sandbox_payments add constraint sandbox_payments_last4_chk
      check (last4 is null or last4 ~ '^[0-9]{4}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sandbox_payments_country_chk') then
    alter table sandbox_payments add constraint sandbox_payments_country_chk
      check (billing_country ~ '^[A-Z]{2}$' and merchant_country ~ '^[A-Z]{2}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sandbox_payments_amount_chk') then
    alter table sandbox_payments add constraint sandbox_payments_amount_chk
      check (amount_cents > 0 and display_amount >= 0);
  end if;
end $$;
