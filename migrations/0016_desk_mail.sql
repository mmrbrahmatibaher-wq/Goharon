create table if not exists house_visits (
  month text not null,
  category text not null,
  visitor text not null,
  primary key (month, category, visitor)
);

create table if not exists support_notes (
  id text primary key,
  client_key text not null,
  email text,
  body text not null,
  reply text,
  created_at timestamptz not null default now(),
  replied_at timestamptz
);

create index if not exists support_notes_client_idx on support_notes (client_key, created_at);
