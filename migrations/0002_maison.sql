-- MAISON auction house: profiles, lots, bids, watchlist, settlement, audit.

create table if not exists profiles (
  user_id text primary key references "user"(id) on delete cascade,
  role text not null default 'member',
  suspended boolean not null default false,
  display_name text,
  kyc_status text not null default 'none',
  created_at timestamptz not null default now()
);

create table if not exists lots (
  id text primary key,
  slug text not null unique,
  lot_no text not null unique,
  title text not null,
  title_en text not null default '',
  category text not null,
  subcategory text not null default '',
  summary text not null default '',
  description text not null default '',
  metal text,
  karat text,
  metal_weight_g double precision,
  gemstone text,
  gem_weight_ct double precision,
  gem_nature text,
  treatment text,
  laboratory text,
  certificate_no text,
  cert_status text not null default 'pending',
  brand text,
  condition text not null default 'new',
  ring_size text,
  chain_length text,
  era text,
  provenance text,
  set_pieces text,
  high_jewelry boolean not null default false,
  image text not null,
  gallery text not null default '[]',
  starting_price integer not null,
  min_increment integer not null,
  reserve_price integer,
  estimate_low integer,
  estimate_high integer,
  current_bid integer,
  bid_count integer not null default 0,
  high_bidder_id text,
  buyer_premium_bps integer not null default 1500,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft',
  created_by text,
  created_at timestamptz not null default now()
);

create table if not exists bids (
  id text primary key,
  lot_id text not null references lots(id) on delete cascade,
  user_id text not null,
  amount integer not null,
  created_at timestamptz not null default now()
);

create table if not exists watchlist (
  user_id text not null,
  lot_id text not null references lots(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, lot_id)
);

create table if not exists settlement_intents (
  lot_id text primary key references lots(id) on delete cascade,
  user_id text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id text primary key,
  actor_id text not null,
  action text not null,
  target text,
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists lots_category_idx on lots (category);
create index if not exists lots_ends_idx on lots (ends_at);
create index if not exists lots_status_idx on lots (status);
create index if not exists bids_lot_idx on bids (lot_id, created_at desc);
create index if not exists bids_user_idx on bids (user_id);
create index if not exists audit_created_idx on audit_log (created_at desc);
