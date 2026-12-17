-- Delivery note for a sale. Written before the test desk will take a payment.
-- No card number is stored here.

create table if not exists sale_delivery (
  sale_id text primary key references sale_results(id),
  user_id text not null references "user"(id),
  recipient_name text not null,
  phone text not null,
  line1 text not null,
  line2 text,
  city text not null,
  region text,
  postal_code text not null,
  country text not null,
  detected_country text,
  updated_at timestamptz not null default now()
);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sale_delivery_country_chk') then
    alter table sale_delivery add constraint sale_delivery_country_chk
      check (country ~ '^[A-Z]{2}$' and (detected_country is null or detected_country ~ '^[A-Z]{2}$'));
  end if;
end $$;
