alter table profiles add column if not exists first_name text;
alter table profiles add column if not exists last_name text;
alter table profiles add column if not exists occupation text;
alter table profiles add column if not exists monthly_income text;
alter table profiles add column if not exists card_number text;

alter table sale_results add column if not exists pay_due_at timestamptz;
alter table sale_results add column if not exists paid_at timestamptz;
alter table sale_results add column if not exists forfeited_at timestamptz;

alter table lots add column if not exists award_voided boolean not null default false;

create table if not exists house_letters (
  id text primary key,
  sale_id text not null unique,
  user_id text not null,
  to_email text not null,
  subject text not null,
  body_text text not null,
  body_html text not null,
  pay_url text not null,
  status text not null default 'pending',
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
