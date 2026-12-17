-- One-time email confirmation links. The raw token is never stored; only its hash.
create table if not exists email_verifications (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_verifications_user_idx
  on email_verifications (user_id, created_at desc);
