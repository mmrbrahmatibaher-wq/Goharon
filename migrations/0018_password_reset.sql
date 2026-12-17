-- One-time password codes. Only the SHA-256 of the six digits is stored.
create table if not exists password_resets (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists password_resets_user_idx
  on password_resets (user_id, created_at desc);