alter table profiles add column if not exists phone text;

create table if not exists sale_results (
  id text primary key,
  lot_id text not null,
  user_id text not null,
  title text not null,
  image text,
  lot_no text,
  slug text,
  amount integer not null,
  ended_at timestamptz not null
);

create unique index if not exists sale_results_close_idx on sale_results (lot_id, ended_at);
create index if not exists sale_results_user_idx on sale_results (user_id, ended_at desc);
